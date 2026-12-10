import {
  canonicalize,
  GENESIS_PREV,
  newSecretKeyHex,
  NODE_IDS,
  positionAt,
  publicKeyHex,
  readingHash,
  satelliteBody,
  signAttestation,
  signHex,
  signReading,
  signSatellite,
  summaryMessage,
  VOYAGE_DAYS,
  voyageSummary,
  type Attestation,
  type NodeId,
  type Reading,
  type VoyageSummary,
} from '@beluga/core';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Container, DEFAULT_CONTROL, type Control } from './physics.ts';
import { parseHwNodes, readTemp } from './sensors.ts';

const CONTAINER = process.env.CONTAINER_ID ?? 'MSKU1234567';
const BASE = (process.env.INGEST_URL ?? 'http://localhost:3000/api/ingest').replace(
  /\/api\/ingest$/,
  ''
);
const TICK_MS = Number(process.env.TICK_MS ?? 2000);
const DATA = process.env.SIM_DATA ?? join(process.cwd(), 'data');
const START = Date.parse(process.env.VOYAGE_START ?? '2026-12-01T06:00:00Z');

mkdirSync(DATA, { recursive: true });

// Each node has its own ed25519 key. On real hardware it would live on the Pi and never leave it.
const keyFile = join(DATA, `keys-${CONTAINER}.json`);
const keys: Record<NodeId, string> = existsSync(keyFile)
  ? JSON.parse(readFileSync(keyFile, 'utf8'))
  : Object.fromEntries(NODE_IDS.map((n) => [n, newSecretKeyHex()]));
writeFileSync(keyFile, JSON.stringify(keys, null, 2));
const pubs = Object.fromEntries(NODE_IDS.map((n) => [n, publicKeyHex(keys[n])])) as Record<
  NodeId,
  string
>;

// Resume the hash chain where we left off, so restarts don't break it.
const stateFile = join(DATA, `state-${CONTAINER}.json`);
const newState = () => ({
  seq: 0,
  minutes: 0,
  reset: 0,
  prev: { A: GENESIS_PREV, B: GENESIS_PREV, C: GENESIS_PREV } as Record<NodeId, string>,
});
const state: ReturnType<typeof newState> = existsSync(stateFile)
  ? { ...newState(), ...JSON.parse(readFileSync(stateFile, 'utf8')) }
  : newState();

// Outbox survives restarts, so readings buffered while offline are never lost.
const outboxFile = join(DATA, `outbox-${CONTAINER}.json`);
const buffer: { readings: Reading[]; attestations: Attestation[] } = existsSync(outboxFile)
  ? JSON.parse(readFileSync(outboxFile, 'utf8'))
  : { readings: [], attestations: [] };
const saveOutbox = () => writeFileSync(outboxFile, JSON.stringify(buffer));
const logFile = join(DATA, `log-${CONTAINER}.jsonl`); // local append-only copy, like the Pi's SQLite
const box = new Container();
const hw = parseHwNodes();
for (const [n, src] of Object.entries(hw))
  console.log(
    `node ${n}: real sensor (${src.kind === 'file' ? src.path : (src.id ?? 'first DS18B20')})`
  );
// With fewer than three real probes, the simulated nodes follow the first real one, so they agree with it (2-of-3) and a real
// warm-up shows as a real excursion. HW_FOLLOW=0 keeps them on the simulated reefer instead.
const follow =
  Object.keys(hw).length > 0 && Object.keys(hw).length < 3 && process.env.HW_FOLLOW !== '0';
if (follow) console.log('simulated nodes follow the real probe (HW_FOLLOW=0 to turn off)');
let control: Control = { ...DEFAULT_CONTROL };
let satHour: Reading[] = [];

let mqtt: { publish: (t: string, m: string, o?: object) => void } | null = null;
if (process.env.MQTT_URL) {
  const { connect } = await import('mqtt');
  mqtt = connect(process.env.MQTT_URL, { clientId: `beluga-sim-${CONTAINER}` });
}

async function post(path: string, body: unknown) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} ${res.status} ${await res.text()}`);
  return res.json();
}

// Optional stand-in for the reefer unit's own telematics (Carrier, Thermo King, Daikin and others send
// supply/return air, setpoint and alarms to the carrier's platform). Set BELUGA_REEFER_KEY to feed it.
const REEFER_KEY = process.env.BELUGA_REEFER_KEY;
async function postReefer(ts: string, pos: { lat: number; lon: number }, scenario: string) {
  const ret = Math.round((box.air + (Math.random() - 0.5) * 0.3) * 10) / 10;
  const alarms = [
    ...(scenario === 'compressor_fail' ? ['COMPRESSOR FAULT'] : []),
    ...(ret > -18 ? ['HIGH TEMP'] : []),
  ];
  const res = await fetch(`${BASE}/api/integrations/reefer`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-beluga-key': REEFER_KEY! },
    body: JSON.stringify({
      container: CONTAINER,
      source: 'reefer-telematics',
      points: [
        {
          ts,
          returnC: ret,
          supplyC: Math.round((ret - 1.6) * 10) / 10,
          setpointC: -22,
          alarms,
          lat: round4(pos.lat),
          lon: round4(pos.lon),
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
}

async function register() {
  await post('/api/nodes', { container: CONTAINER, nodes: pubs });
}

async function pollControl() {
  try {
    const res = await fetch(`${BASE}/api/sim/control?container=${CONTAINER}`);
    if (res.ok) control = { ...DEFAULT_CONTROL, ...(await res.json()) };
  } catch {
    /* keep last control */
  }
}

// End of voyage: each node recomputes the summary from its own log and signs it only if it matches.
const signedSummaries = new Set<string>();
const warned = new Set<string>();
const warnOnce = (key: string, msg: string) => {
  if (!warned.has(key)) console.error(msg);
  warned.add(key);
};
async function signSummaryIfAsked() {
  try {
    const res = await fetch(`${BASE}/api/summary?container=${CONTAINER}`);
    const pending = (await res.json()) as {
      summary: VoyageSummary;
      upToSeq: number;
      sigs: { node: string }[];
    } | null;
    if (!pending) return;
    const key = canonicalize(pending.summary);
    if (signedSummaries.has(key)) return;
    const log: Reading[] = existsSync(logFile)
      ? readFileSync(logFile, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l))
      : [];
    const mine = voyageSummary(
      CONTAINER,
      log
        .filter((r) => r.seq <= pending.upToSeq)
        .map((r) => ({
          node: r.node,
          seq: r.seq,
          ts: r.ts,
          t_air_c: r.t_air_c,
          hash: readingHash(r),
        }))
    );
    if (canonicalize(mine) !== key) {
      if (!warned.has(key))
        console.error("summary does not match this node's log, not signing", {
          server: pending.summary,
          mine,
        });
      warned.add(key);
      return;
    }
    const msg = summaryMessage(mine);
    for (const node of NODE_IDS) {
      if (node === 'C' && control.fault === 'dead') continue;
      if (pending.sigs.some((x) => x.node === node)) continue;
      await post('/api/summary', {
        container: CONTAINER,
        node,
        signature: signHex(msg, keys[node]),
      });
      console.log(`node ${node} signed the voyage summary`);
    }
    signedSummaries.add(key);
  } catch (e) {
    console.error('summary signing failed:', (e as Error).message);
  }
}

async function tick() {
  await pollControl();
  if (control.reset && control.reset !== state.reset) {
    // The app started a new voyage: start a fresh chain, keep the node keys.
    Object.assign(state, newState(), { reset: control.reset });
    buffer.readings = [];
    buffer.attestations = [];
    writeFileSync(logFile, '');
    saveOutbox();
    writeFileSync(stateFile, JSON.stringify(state));
    box.air = -22;
    box.doorTicks = 0;
    signedSummaries.clear();
    warned.clear();
    await register();
    console.log('new voyage started');
    return;
  }
  await signSummaryIfAsked();
  if (control.paused) return;
  if (state.minutes >= VOYAGE_DAYS * 24 * 60) return; // arrived
  const minutes = Math.max(1, Math.min(control.speed, 240));
  state.minutes += minutes;
  state.seq += 1;
  // Failure-voyage preset: from the set day on, behave as if the compressor failed.
  const failed =
    !!control.failAtDay &&
    state.minutes >= control.failAtDay * 24 * 60 &&
    control.scenario === 'normal';
  const effective: Control = failed ? { ...control, scenario: 'compressor_fail' } : control;
  const door = box.step(effective, minutes);
  // Read each real probe once per tick (a DS18B20 read takes about 0.75 s).
  const real = Object.fromEntries(
    (Object.entries(hw) as [NodeId, NonNullable<(typeof hw)[NodeId]>][]).map(([n, src]) => [
      n,
      readTemp(src),
    ])
  ) as Partial<Record<NodeId, number | undefined>>;
  const lead = (Object.entries(real) as [NodeId, number | undefined][]).find(
    ([, t]) => t !== undefined
  );
  if (follow && lead) box.follow(lead[0], lead[1]!);
  const ts = new Date(START + state.minutes * 60000).toISOString();
  const pos = positionAt(state.minutes / (VOYAGE_DAYS * 24 * 60));

  const fresh: Reading[] = [];
  for (const node of NODE_IDS) {
    if (node === 'C' && control.fault === 'dead') continue;
    const sensed = box.sense(node, effective);
    if (hw[node]) {
      // Real probe: its temperature replaces the simulated one. No reading, no signature: the node goes silent.
      const t = real[node];
      if (t === undefined) {
        warnOnce(`hw-${node}`, `node ${node}: sensor not readable, skipping`);
        continue;
      }
      sensed.t_air_c = Math.round(t * 100) / 100;
      sensed.t_probe_c = sensed.t_air_c;
    }
    const r = signReading(
      {
        v: 1,
        container: CONTAINER,
        node,
        seq: state.seq,
        ts,
        ...sensed,
        door,
        lat: round4(pos.lat),
        lon: round4(pos.lon),
        prev: state.prev[node],
      },
      keys[node]
    );
    state.prev[node] = readingHash(r);
    fresh.push(r);
  }
  // Peer countersigning: every live node attests every other node's reading.
  const atts = fresh.flatMap((r) =>
    fresh.filter((o) => o.node !== r.node).map((o) => signAttestation(o.node, r, keys[o.node]))
  );

  appendFileSync(logFile, fresh.map((r) => JSON.stringify(r)).join('\n') + '\n');
  writeFileSync(stateFile, JSON.stringify(state));
  buffer.readings.push(...fresh);
  buffer.attestations.push(...atts);
  saveOutbox();
  for (const r of fresh)
    mqtt?.publish(`cp/${CONTAINER}/${r.node}/reading`, JSON.stringify(r), { qos: 1 });

  process.stdout.write(
    `#${state.seq} ${ts.slice(0, 16)} ${pos.leg.padEnd(32)} air ${fresh.map((r) => `${r.node}:${r.t_air_c}`).join(' ')} ${effective.scenario}${control.fault !== 'none' ? ` C:${control.fault}` : ''}${control.offline ? ` OFFLINE(${buffer.readings.length})` : ''}\n`
  );

  if (REEFER_KEY && !control.offline)
    postReefer(ts, pos, effective.scenario).catch((e) =>
      warnOnce('reefer', `reefer feed failed: ${(e as Error).message}`)
    );

  if (control.offline) {
    // At sea with no link: keep buffering, but send a small signed summary over the (simulated) satellite modem each voyage hour.
    satHour.push(...fresh);
    if (Math.floor(state.minutes / 60) !== Math.floor((state.minutes - minutes) / 60)) {
      const body = satelliteBody(CONTAINER, ts, satHour);
      satHour = [];
      if (body) {
        const live = Object.fromEntries(
          NODE_IDS.filter((n) => !(n === 'C' && control.fault === 'dead')).map((n) => [n, keys[n]])
        );
        post('/api/satellite', signSatellite(body, live)).catch((e) =>
          console.error('satellite summary failed:', (e as Error).message)
        );
      }
    }
    return;
  }
  satHour = [];
  try {
    // The voyage tag lets the app drop a batch that was in flight when someone started a new voyage.
    await post('/api/ingest', { ...buffer, voyage: state.reset });
    buffer.readings = [];
    buffer.attestations = [];
    saveOutbox();
  } catch (e) {
    console.error('ingest failed, buffering:', (e as Error).message);
  }
}

const round4 = (x: number) => Math.round(x * 10000) / 10000;

console.log(`Beluga simulator: container ${CONTAINER}, 3 nodes, sending to ${BASE}`);
for (const n of NODE_IDS) console.log(`  node ${n} public key ${pubs[n]}`);
for (;;) {
  try {
    await register();
    break;
  } catch (e) {
    console.error('waiting for app:', (e as Error).message);
    await new Promise((r) => setTimeout(r, 3000));
  }
}
let busy = false;
setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    await tick();
  } finally {
    busy = false;
  }
}, TICK_MS);
