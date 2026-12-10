// Runs the node tests T2–T9 from the hardware guide against a running app and sim, and prints PASS/FAIL per test.
//
//   pnpm field-tests                 all software tests (app on :3000 and `pnpm sim` running)
//   pnpm field-tests T2 T9           only those tests
//   pnpm field-tests --hardware      real probes: asks you to warm or unplug a probe instead of using the sim's faults
//
// BELUGA_URL (default http://localhost:3000) and CONTAINER_ID (default MSKU1234567) pick the target.
// BELUGA_OPERATOR_TOKEN must match the app's: the tests change the demo, which only the operator may do.
// T1 (cold survival of the case) is physical only and was cut with the Peltier case, so it is not here.
// The tests change the sim's scenario and faults and set them back to normal afterwards. Results go to docs/tests.md by hand.
import { createInterface } from 'node:readline/promises';
import {
  GENESIS_PREV,
  newSecretKeyHex,
  publicKeyHex,
  readingHash,
  signReading,
  type EvidencePack,
  type UnsignedReading,
} from '../packages/core/src/index.ts';

const BASE = (process.env.BELUGA_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const C = process.env.CONTAINER_ID ?? 'MSKU1234567';
const args = process.argv.slice(2);
const hardware = args.includes('--hardware');
const only = args.filter((a) => /^T\d$/i.test(a)).map((a) => a.toUpperCase());

type Snap = {
  readings: { node: string; seq: number; ts: string; tilt: number }[];
  trusted: { seq: number; status: string; agreeing: string }[];
  alerts: { key: string; title: string }[];
  events: { id: number; kind: string; node: string | null; detail: string }[];
};
// The app only lets the operator change the demo and read the data: scripts use BELUGA_OPERATOR_TOKEN (same value as the app's .env).
const auth: Record<string, string> = process.env.BELUGA_OPERATOR_TOKEN
  ? { 'x-beluga-token': process.env.BELUGA_OPERATOR_TOKEN }
  : {};
const get = async <T>(path: string): Promise<T> => {
  const res = await fetch(BASE + path, { cache: 'no-store', headers: auth });
  if (res.status === 401 || res.status === 403)
    throw new Error("the app refused: set BELUGA_OPERATOR_TOKEN to the value in the app's .env");
  return res.json() as Promise<T>;
};
const post = (path: string, body: unknown) =>
  fetch(BASE + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...auth },
    body: JSON.stringify(body),
  });
const snap = () => get<Snap>(`/api/containers/${C}`);
const control = (patch: Record<string, unknown>) =>
  post('/api/sim/control', { container: C, ...patch });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const maxEvent = async () => Math.max(0, ...(await snap()).events.map((e) => e.id));
const newEvents = async (after: number) => (await snap()).events.filter((e) => e.id > after);

async function waitFor(what: string, ok: () => Promise<boolean>, timeoutMs = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await ok()) return Math.round((Date.now() - t0) / 1000);
    await sleep(1000);
  }
  throw new Error(`timed out after ${timeoutMs / 1000} s waiting for ${what}`);
}

async function ask(q: string) {
  if (!process.stdin.isTTY) throw new Error(`needs a person: ${q}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question(`  → ${q} Press Enter when done. `);
  rl.close();
}

const latestSeq = async () => Math.max(0, ...(await snap()).readings.map((r) => r.seq));

const TESTS: Record<string, { name: string; run: () => Promise<string> }> = {
  T2: {
    name: 'Agreement: one sensor reading wrong raises a disagreement',
    run: async () => {
      const base = await maxEvent();
      if (hardware) await ask('Warm ONE probe in your hand (or put it in warm water).');
      else await control({ fault: 'tamper' });
      const s = await waitFor(
        'a sensor disagreement',
        async () => (await newEvents(base)).some((e) => e.kind === 'sensor_disagreement'),
        hardware ? 180_000 : 60_000
      );
      const e = (await newEvents(base)).find((x) => x.kind === 'sensor_disagreement')!;
      return `after ${s} s: ${e.detail}`;
    },
  },
  T3: {
    name: 'Door: opening the door logs a door event',
    run: async () => {
      const base = await maxEvent();
      await control({ scenario: 'door_open' }); // the door switch stays simulated on the Pi too
      const s = await waitFor(
        'a door event',
        async () => (await newEvents(base)).some((e) => e.kind === 'door_open'),
        30_000
      );
      return `door event after ${s} s`;
    },
  },
  T4: {
    name: 'Tamper: tilting a node more than 30° raises a tilt alert',
    run: async () => {
      await control({ fault: 'none' });
      await sleep(3000);
      const base = await latestSeq();
      await control({ fault: 'tamper' }); // tilt is simulated: the sim tilts node C 35–45° when tampering starts
      const tilted = async () => (await snap()).readings.find((r) => r.seq > base && r.tilt > 30);
      const s = await waitFor('a tilted reading', async () => !!(await tilted()), 30_000);
      const r = (await tilted())!;
      const alert = (await snap()).alerts.find((a) => a.key === `tilt:${r.node}`);
      if (!alert) throw new Error(`node ${r.node} read ${r.tilt}° but no tilt alert`);
      return `after ${s} s: ${alert.title}`;
    },
  },
  T5: {
    name: 'Offline: no link for a while, then every reading arrives with no gap',
    run: async () => {
      const base = await maxEvent();
      const before = await latestSeq();
      await control({ offline: true });
      await sleep(10_000);
      const during = await latestSeq();
      await control({ offline: false });
      await waitFor('the outbox to catch up', async () => (await latestSeq()) > during + 3, 60_000);
      const s = await snap();
      const seqs = [...new Set(s.trusted.map((t) => t.seq))]
        .filter((q) => q >= before)
        .sort((a, b) => a - b);
      const holes = seqs.filter((q, i) => i > 0 && q !== seqs[i - 1] + 1);
      const breaks = (await newEvents(base)).filter((e) => e.kind === 'chain_break');
      if (holes.length || breaks.length)
        throw new Error(`holes at ${holes.join(', ') || 'none'}, chain breaks: ${breaks.length}`);
      return `link off 10 s; readings ${before}→${seqs.at(-1)} all arrived, no hole, no chain break`;
    },
  },
  T6: {
    name: 'Power cut: after a restart the chain continues',
    run: async () => {
      const base = await maxEvent();
      await ask(
        "Stop the node software (Ctrl+C on `pnpm sim`, or pull the Pi's power), wait 1 minute, start it again."
      );
      const after = await latestSeq();
      await waitFor('readings to resume', async () => (await latestSeq()) > after + 2, 90_000);
      const ev = await newEvents(base);
      const breaks = ev.filter((e) => e.kind === 'chain_break');
      if (breaks.length) throw new Error(`${breaks.length} chain breaks after the restart`);
      const gap = ev.find((e) => e.kind === 'gap');
      return `chain continues${gap ? `; ${gap.detail}` : ' (readings carry voyage time, which carries on across restarts, so no gap is expected)'}`;
    },
  },
  T7: {
    name: 'Signature: an edited reading is rejected by the server',
    run: async () => {
      // A scratch container with its own key, so the demo container's record stays clean.
      const sk = newSecretKeyHex();
      const test = `TEST${Date.now().toString().slice(-7)}`;
      await post('/api/nodes', { container: test, nodes: { A: publicKeyHex(sk) } });
      const body: UnsignedReading = {
        v: 1,
        container: test,
        node: 'A',
        seq: 1,
        ts: new Date().toISOString(),
        t_air_c: -21.5,
        t_probe_c: -21.8,
        rh: 70,
        case_c: 12,
        door: false,
        tilt_deg: 1,
        prev: GENESIS_PREV,
      };
      const good = signReading(body, sk);
      const edited = {
        ...signReading({ ...body, seq: 2, prev: readingHash(good) }, sk),
        t_air_c: -25,
      }; // colder than measured, signature kept
      const r1 = (await (await post('/api/ingest', { readings: [good] })).json()) as {
        badSig: number;
      };
      const r2 = (await (await post('/api/ingest', { readings: [edited] })).json()) as {
        badSig: number;
      };
      if (r1.badSig !== 0 || r2.badSig !== 1)
        throw new Error(`honest badSig=${r1.badSig}, edited badSig=${r2.badSig}`);
      return `honest reading accepted, edited reading flagged and excluded (container ${test})`;
    },
  },
  T8: {
    name: 'QR: the check page shows the right node and a fresh reading',
    run: async () => {
      const pack = await get<EvidencePack>(`/api/evidence/${C}`);
      const r = pack.readings.at(-1)!;
      const html = await (
        await fetch(`${BASE}/verify?c=${C}&n=${r.node}&s=${r.seq}&h=${readingHash(r).slice(0, 16)}`)
      ).text();
      if (!html.includes('valid ed25519'))
        throw new Error('check page does not show a valid signature');
      const lag = (await latestSeq()) - r.seq;
      if (lag > 2) throw new Error(`reading is ${lag} intervals old`);
      return `node ${r.node} reading #${r.seq} verifies, ${lag} interval(s) behind live`;
    },
  },
  T9: {
    name: 'Peer failure: with one node down the other two still give a trusted value',
    run: async () => {
      if (hardware) await ask('Unplug ONE probe (its node goes silent).');
      else await control({ fault: 'dead' });
      await waitFor(
        'a silent-node alert',
        async () => (await snap()).alerts.some((a) => a.key.startsWith('silent:')),
        hardware ? 180_000 : 60_000
      );
      const s = await snap();
      const last = s.trusted.at(-1)!;
      if (last.status !== 'trusted' || last.agreeing.length !== 2)
        throw new Error(`latest point is ${last.status} with ${last.agreeing}`);
      return `node down, trusted value still from nodes ${last.agreeing.split('').join(' and ')}`;
    },
  },
};

const run = Object.entries(TESTS)
  .filter(([id]) => !only.length || only.includes(id))
  .filter(([id]) => id !== 'T6' || only.includes('T6') || process.stdin.isTTY);
console.log(
  `Beluga node tests against ${BASE}, container ${C}${hardware ? ', real probes' : ', simulated nodes'}\n`
);
let failed = 0;
for (const [id, t] of run) {
  process.stdout.write(`${id} ${t.name}\n`);
  try {
    console.log(`   PASS  ${await t.run()}`);
  } catch (e) {
    failed++;
    console.log(`   FAIL  ${(e as Error).message}`);
  } finally {
    await control({ scenario: 'normal', fault: 'none', offline: false });
    await sleep(2000);
  }
}
console.log(`\n${run.length - failed} of ${run.length} passed.`);
process.exit(failed ? 1 : 0);
