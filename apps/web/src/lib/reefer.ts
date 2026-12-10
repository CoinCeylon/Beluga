import { createHash, timingSafeEqual } from 'node:crypto';
import 'server-only';
import { db, tx } from './db';

// Data that the reefer's own systems already produce: the controller's supply/return air and setpoint,
// its alarms, and its GPS, sent by the carrier's telematics platform; or a data logger's export file.
// None of it is signed by Beluga's sensors, so it never votes. It sits beside them as a second witness:
// if the reefer's own reading and the sensors' agreed reading drift apart, the record says so.

export type ReeferPoint = {
  ts: string;
  supplyC?: number | null;
  returnC?: number | null;
  setpointC?: number | null;
  alarms?: string[];
  lat?: number | null;
  lon?: number | null;
};

const DIFF_WARN_C = 3; // the reefer's return air and the sensors' agreed reading should be within a few degrees
const now = () => new Date().toISOString();
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

function event(container: string, ts: string, kind: string, detail: string) {
  db.prepare(
    'INSERT INTO events (container, ts, kind, node, detail, created_at) VALUES (?,?,?,NULL,?,?)'
  ).run(container, ts, kind, detail, now());
}

/** The telematics gateway's key (BELUGA_REEFER_KEY). Each gateway gets its own key in production. */
export function checkGatewayKey(req: Request) {
  const want = process.env.BELUGA_REEFER_KEY;
  const got = req.headers.get('x-beluga-key') ?? '';
  if (!want) return false;
  const a = Buffer.from(createHash('sha256').update(want).digest('hex')),
    b = Buffer.from(createHash('sha256').update(got).digest('hex'));
  return timingSafeEqual(a, b);
}

export function validPoint(p: unknown): p is ReeferPoint {
  const x = p as ReeferPoint;
  return (
    !!x &&
    typeof x.ts === 'string' &&
    !Number.isNaN(Date.parse(x.ts)) &&
    [x.supplyC, x.returnC].some((v) => num(v) !== null)
  );
}

/** Store points from one source. New alarms and big disagreements with the sensors go into the event log. */
export function addTelemetry(container: string, source: string, points: ReeferPoint[]) {
  let accepted = 0;
  tx(() => {
    const last = db
      .prepare(
        'SELECT alarms FROM reefer_telemetry WHERE container=? AND source=? ORDER BY ts DESC LIMIT 1'
      )
      .get(container, source) as { alarms: string } | undefined;
    let active = new Set<string>(last ? JSON.parse(last.alarms) : []);
    for (const p of [...points].sort((a, b) => a.ts.localeCompare(b.ts))) {
      const ts = new Date(p.ts).toISOString();
      const alarms = (p.alarms ?? []).map((a) => String(a).slice(0, 60)).slice(0, 10);
      const r = db
        .prepare(
          `INSERT OR IGNORE INTO reefer_telemetry (container, source, ts, supply_c, return_c, setpoint_c, alarms, lat, lon, received_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          container,
          source,
          ts,
          num(p.supplyC),
          num(p.returnC),
          num(p.setpointC),
          JSON.stringify(alarms),
          num(p.lat),
          num(p.lon),
          now()
        );
      if (!r.changes) continue;
      accepted++;
      for (const a of alarms)
        if (!active.has(a))
          event(container, ts, 'reefer_alarm', `The reefer unit raised an alarm: ${a}.`);
      for (const a of active)
        if (!alarms.includes(a))
          event(container, ts, 'reefer_alarm_cleared', `The reefer unit cleared its alarm: ${a}.`);
      active = new Set(alarms);
    }
  });
  if (accepted) crossCheck(container, source);
  return { accepted, duplicates: points.length - accepted };
}

/** Compare the reefer's latest return air with the sensors' agreed reading at about the same time. */
function crossCheck(container: string, source: string) {
  const r = db
    .prepare(
      'SELECT ts, return_c, supply_c FROM reefer_telemetry WHERE container=? AND source=? ORDER BY ts DESC LIMIT 1'
    )
    .get(container, source) as
    { ts: string; return_c: number | null; supply_c: number | null } | undefined;
  const t = db
    .prepare(
      'SELECT ts, value FROM trusted WHERE container=? AND value IS NOT NULL AND ts<=? ORDER BY ts DESC LIMIT 1'
    )
    .get(container, r?.ts ?? '') as { ts: string; value: number } | undefined;
  const reefer = r?.return_c ?? r?.supply_c;
  if (reefer == null || !t || Math.abs(Date.parse(r!.ts) - Date.parse(t.ts)) > 3 * 3600_000) return;
  const diff = Math.abs(reefer - t.value);
  const since = new Date(Date.parse(r!.ts) - 6 * 3600_000).toISOString();
  const prev = db
    .prepare("SELECT 1 FROM events WHERE container=? AND kind='reefer_mismatch' AND ts > ?")
    .get(container, since);
  if (diff > DIFF_WARN_C && !prev) {
    event(
      container,
      r!.ts,
      'reefer_mismatch',
      `The reefer unit reads ${reefer.toFixed(1)} °C but the sensors in the cargo agree on ${t.value.toFixed(1)} °C. One of them needs checking.`
    );
  }
}

/** A logger export: "time,temperature" rows (any header, comma or semicolon). Returns parsed points or a plain error. */
export function parseLoggerCsv(text: string): ReeferPoint[] {
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const points: ReeferPoint[] = [];
  for (const line of rows) {
    const [ts, temp] = line.split(/[;,\t]/).map((c) => c.trim().replace(/^"|"$/g, ''));
    const v = Number(temp?.replace(',', '.'));
    if (!ts || Number.isNaN(Date.parse(ts)) || !Number.isFinite(v)) continue; // header or junk line
    points.push({ ts, returnC: v });
  }
  if (!points.length) throw new Error('No rows like 2026-12-01T06:00Z,-21.8 found in that file');
  if (points.length > 20000) throw new Error('That file has more than 20,000 rows');
  return points;
}

export const fileHash = (text: string) => createHash('sha256').update(text).digest('hex');

export function importLogger(container: string, name: string, text: string, by: string) {
  const points = parseLoggerCsv(text);
  const hash = fileHash(text);
  const source = `logger:${hash.slice(0, 12)}`;
  const res = addTelemetry(container, source, points);
  event(
    container,
    points[0].ts,
    'logger_imported',
    `${by} added a data logger file "${name.slice(0, 80)}" with ${points.length} readings. File fingerprint ${hash.slice(0, 16)}…`
  );
  return { ...res, source, hash, rows: points.length };
}

/** Latest point per source, for the dashboard. */
export function reeferLatest(container: string) {
  const rows = db
    .prepare(
      `SELECT source, ts, supply_c, return_c, setpoint_c, alarms FROM reefer_telemetry r WHERE container=?
    AND ts=(SELECT MAX(ts) FROM reefer_telemetry WHERE container=r.container AND source=r.source) ORDER BY source`
    )
    .all(container) as {
    source: string;
    ts: string;
    supply_c: number | null;
    return_c: number | null;
    setpoint_c: number | null;
    alarms: string;
  }[];
  return rows.map((r) => ({ ...r, alarms: JSON.parse(r.alarms) as string[] }));
}
