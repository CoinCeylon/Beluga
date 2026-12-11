import 'server-only';
import { db } from './db';
import { addTelemetry } from './reefer';
import { PARTIES, type Role } from './roles';

// Level 0 of the witness ladder: no logger file and no telematics, only the reefer's own display. Someone on the
// shipment (usually the forwarder's crew) types what the display shows; a different company countersigns it with a
// fingerprint. Only countersigned readings join the record ("manual:countersigned"); the rest wait.

type Row = Record<string, unknown>;
const now = () => new Date().toISOString();

/** The voyage's current time: the latest sensor or reefer timestamp, or the wall clock before the voyage starts. */
function voyageNow(container: string): string {
  const r = db
    .prepare(
      `SELECT MAX(ts) AS ts FROM (SELECT ts FROM readings WHERE container=? UNION ALL
       SELECT ts FROM reefer_telemetry WHERE container=? AND source NOT LIKE 'manual:%')`
    )
    .get(container, container) as { ts: string | null };
  return r.ts ?? now();
}

export function addManualReading(
  container: string,
  role: Role,
  accountId: string,
  tempC: number,
  note: string
) {
  if (!Number.isFinite(tempC) || tempC < -60 || tempC > 40)
    throw new Error('Enter the temperature the reefer display shows, between -60 and 40 °C');
  // Two readings at the same voyage moment would collapse into one row of the record, so keep them apart.
  const last = db
    .prepare('SELECT MAX(ts) AS ts FROM manual_readings WHERE container=?')
    .get(container) as { ts: string | null };
  let ts = voyageNow(container);
  if (last.ts && ts <= last.ts) ts = new Date(Date.parse(last.ts) + 60_000).toISOString();
  db.prepare(
    'INSERT INTO manual_readings (container, ts, temp_c, note, by_role, by_account, created_at) VALUES (?,?,?,?,?,?,?)'
  ).run(
    container,
    ts,
    Math.round(tempC * 10) / 10,
    note.trim().slice(0, 120) || null,
    role,
    accountId,
    now()
  );
  db.prepare(
    'INSERT INTO events (container, ts, kind, node, detail, created_at) VALUES (?,?,?,NULL,?,?)'
  ).run(
    container,
    ts,
    'manual_reading',
    `${PARTIES[role as keyof typeof PARTIES]?.org ?? role} read ${tempC.toFixed(1)} °C on the reefer display. Waiting for another company to countersign.`,
    now()
  );
}

export function countersignManualReading(
  container: string,
  id: number,
  role: Role,
  accountId: string
) {
  const r = db
    .prepare('SELECT * FROM manual_readings WHERE id=? AND container=?')
    .get(id, container) as Row | undefined;
  if (!r) throw new Error('No such reading');
  if (r.countersigned_at) throw new Error('Already countersigned');
  if (r.by_account === accountId || r.by_role === role)
    throw new Error('Another company must countersign this reading');
  db.prepare('UPDATE manual_readings SET countersigned_by=?, countersigned_at=? WHERE id=?').run(
    role,
    now(),
    id
  );
  addTelemetry(container, 'manual:countersigned', [
    { ts: String(r.ts), returnC: Number(r.temp_c) },
  ]);
  db.prepare(
    'INSERT INTO events (container, ts, kind, node, detail, created_at) VALUES (?,?,?,NULL,?,?)'
  ).run(
    container,
    String(r.ts),
    'manual_reading',
    `${PARTIES[role as keyof typeof PARTIES]?.org ?? role} countersigned the manual reading of ${Number(r.temp_c).toFixed(1)} °C.`,
    now()
  );
}

export function manualReadings(container: string) {
  return (
    db
      .prepare(
        'SELECT id, ts, temp_c, note, by_role, countersigned_by, countersigned_at FROM manual_readings WHERE container=? ORDER BY ts DESC, id DESC LIMIT 50'
      )
      .all(container) as Row[]
  ).map((r) => ({
    id: Number(r.id),
    ts: String(r.ts),
    tempC: Number(r.temp_c),
    note: (r.note as string | null) ?? null,
    by: String(r.by_role),
    countersignedBy: (r.countersigned_by as string | null) ?? null,
  }));
}
