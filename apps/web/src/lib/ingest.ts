import {
  FROZEN_SEAFOOD,
  GENESIS_PREV,
  agree,
  readingHash,
  verifyAttestation,
  verifyReading,
  type Attestation,
  type NodeId,
  type Reading,
} from '@beluga/core';
import 'server-only';
import { db, tx } from './db';
import { containerSnapshot } from './queries';

type Row = Record<string, unknown>;

function addEvent(
  container: string,
  ts: string,
  kind: string,
  node: string | null,
  detail: string
) {
  db.prepare(
    'INSERT INTO events (container, ts, kind, node, detail, created_at) VALUES (?,?,?,?,?,?)'
  ).run(container, ts, kind, node, detail, new Date().toISOString());
}

export function registerNodes(container: string, nodes: Record<string, string>) {
  tx(() => {
    for (const [node, pubkey] of Object.entries(nodes)) {
      const existing = db
        .prepare('SELECT pubkey FROM nodes WHERE container=? AND node=?')
        .get(container, node) as Row | undefined;
      if (existing && existing.pubkey !== pubkey) {
        addEvent(
          container,
          new Date().toISOString(),
          'key_changed',
          node,
          'Node presented a new public key. Old readings still verify against the old key only.'
        );
      }
      db.prepare(
        'INSERT INTO nodes (container, node, pubkey) VALUES (?,?,?) ON CONFLICT(container,node) DO UPDATE SET pubkey=excluded.pubkey'
      ).run(container, node, pubkey);
    }
  });
}

export interface IngestResult {
  accepted: number;
  duplicates: number;
  badSig: number;
  chainBreaks: number;
  attestations: number;
}

export function ingest(readings: Reading[], attestations: Attestation[] = []): IngestResult {
  const res: IngestResult = {
    accepted: 0,
    duplicates: 0,
    badSig: 0,
    chainBreaks: 0,
    attestations: 0,
  };
  const touched = new Map<string, Set<number>>();
  const sorted = [...readings].sort((a, b) => a.seq - b.seq);

  tx(() => {
    for (const r of sorted) {
      const key = db
        .prepare('SELECT pubkey FROM nodes WHERE container=? AND node=?')
        .get(r.container, r.node) as Row | undefined;
      const dup = db
        .prepare('SELECT 1 FROM readings WHERE container=? AND node=? AND seq=?')
        .get(r.container, r.node, r.seq);
      if (dup) {
        res.duplicates++;
        continue;
      }
      const sigOk = !!key && verifyReading(r, key.pubkey as string);
      const before = db
        .prepare(
          'SELECT hash, ts FROM readings WHERE container=? AND node=? AND seq<? ORDER BY seq DESC LIMIT 2'
        )
        .all(r.container, r.node, r.seq) as Row[];
      const prevRow = before[0];
      const expectedPrev = prevRow ? (prevRow.hash as string) : GENESIS_PREV;
      const chainOk = r.prev === expectedPrev;
      const prevDoor = db
        .prepare('SELECT door FROM readings WHERE container=? AND seq<? ORDER BY seq DESC LIMIT 1')
        .get(r.container, r.seq) as Row | undefined;

      db.prepare(
        `INSERT INTO readings (container,node,seq,ts,t_air,t_probe,rh,case_c,door,tilt,lat,lon,hash,prev,sig,sig_ok,chain_ok,received_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        r.container,
        r.node,
        r.seq,
        r.ts,
        r.t_air_c,
        r.t_probe_c,
        r.rh,
        r.case_c,
        r.door ? 1 : 0,
        r.tilt_deg,
        r.lat ?? null,
        r.lon ?? null,
        readingHash(r),
        r.prev,
        r.sig,
        sigOk ? 1 : 0,
        chainOk ? 1 : 0,
        new Date().toISOString()
      );
      res.accepted++;
      if (!sigOk) {
        res.badSig++;
        addEvent(
          r.container,
          r.ts,
          'bad_signature',
          r.node,
          `Reading #${r.seq} failed signature check and is excluded.`
        );
      }
      if (!chainOk) {
        res.chainBreaks++;
        addEvent(
          r.container,
          r.ts,
          'chain_break',
          r.node,
          `Reading #${r.seq} does not link to the previous reading. Data may be missing or altered.`
        );
      }
      // A node that was off (power cut, flat battery) comes back later than its usual interval. The chain still links, so nothing
      // was removed, but the record should show the hole.
      if (chainOk && before.length === 2) {
        const gap = Date.parse(r.ts) - Date.parse(before[0].ts as string),
          usual = Date.parse(before[0].ts as string) - Date.parse(before[1].ts as string);
        if (usual > 0 && gap > 2.5 * usual)
          addEvent(
            r.container,
            r.ts,
            'gap',
            r.node,
            `Sensor ${r.node} sent nothing for ${Math.round(gap / 60000)} min (power cut or fault). Its record still links up, so no reading was removed.`
          );
      }
      if (r.door && !(prevDoor && prevDoor.door) && r.node === 'A')
        addEvent(r.container, r.ts, 'door_open', null, 'Container door opened.');
      if (!touched.has(r.container)) touched.set(r.container, new Set());
      touched.get(r.container)!.add(r.seq);
    }

    for (const a of attestations) {
      const key = db
        .prepare('SELECT pubkey FROM nodes WHERE container=? AND node=?')
        .get(a.container, a.by) as Row | undefined;
      const target = db
        .prepare('SELECT hash FROM readings WHERE container=? AND node=? AND seq=?')
        .get(a.container, a.node, a.seq) as Row | undefined;
      const ok =
        !!key && verifyAttestation(a, key.pubkey as string) && !!target && target.hash === a.hash;
      db.prepare(
        'INSERT OR IGNORE INTO attestations (container,by_node,node,seq,hash,sig,ok) VALUES (?,?,?,?,?,?,?)'
      ).run(a.container, a.by, a.node, a.seq, a.hash, a.sig, ok ? 1 : 0);
      res.attestations++;
    }

    for (const [container, seqs] of touched) {
      for (const seq of [...seqs].sort((a, b) => a - b)) recomputeTrusted(container, seq);
    }
  });
  for (const container of touched.keys()) logNewAlerts(container);
  return res;
}

// Each alert goes into the evidence log once, when it first fires, so the record shows who was warned and when.
// Outvoted nodes and excursions already have their own events.
const activeAlerts = new Map<string, Set<string>>();
function logNewAlerts(container: string) {
  const alerts = containerSnapshot(container, 200).alerts.filter(
    (a) => (!/^(outvoted|above):/.test(a.key) && a.level !== 'info') || a.key.startsWith('drift:')
  );
  const seen = activeAlerts.get(container) ?? new Set<string>();
  for (const a of alerts)
    if (!seen.has(a.key))
      addEvent(container, a.ts, 'alert', a.node ?? null, `${a.title}. ${a.detail}`);
  activeAlerts.set(container, new Set(alerts.map((a) => a.key)));
}

function recomputeTrusted(container: string, seq: number) {
  const rows = db
    .prepare('SELECT node, t_air, ts FROM readings WHERE container=? AND seq=? AND sig_ok=1')
    .all(container, seq) as Row[];
  if (!rows.length) return;
  const ts = rows[0].ts as string;
  const p = agree(
    ts,
    rows.map((r) => ({ node: r.node as NodeId, t_air_c: r.t_air as number }))
  );
  const before = db
    .prepare(
      'SELECT value, status, outliers FROM trusted WHERE container=? AND seq<? ORDER BY seq DESC LIMIT 1'
    )
    .get(container, seq) as Row | undefined;
  db.prepare(
    'INSERT INTO trusted (container,seq,ts,value,status,agreeing,outliers) VALUES (?,?,?,?,?,?,?) ON CONFLICT(container,seq) DO UPDATE SET value=excluded.value,status=excluded.status,agreeing=excluded.agreeing,outliers=excluded.outliers'
  ).run(container, seq, ts, p.value, p.status, p.agreeing.join(''), p.outliers.join(''));

  if (rows.length < 3) return; // wait for the full set before raising events
  const prevOut = (before?.outliers as string) ?? '';
  const nowOut = p.outliers.join('');
  if (nowOut && nowOut !== prevOut)
    addEvent(
      container,
      ts,
      'sensor_disagreement',
      nowOut,
      `Sensor ${nowOut} disagrees with the other two, so its readings are left out until it agrees again.`
    );
  if (!nowOut && prevOut)
    addEvent(container, ts, 'sensors_agree', null, 'All three sensors agree again.');
  const limit = FROZEN_SEAFOOD.limitC;
  const wasAbove = before?.value != null && (before.value as number) > limit;
  const isAbove = p.value != null && p.value > limit;
  if (isAbove && !wasAbove)
    addEvent(
      container,
      ts,
      'excursion_start',
      null,
      `Trusted temperature ${p.value} °C is above the ${limit} °C limit.`
    );
  if (!isAbove && wasAbove && p.value != null)
    addEvent(container, ts, 'excursion_end', null, `Back within limit at ${p.value} °C.`);
}
