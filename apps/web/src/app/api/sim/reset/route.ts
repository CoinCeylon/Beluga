import { authError, requireOperator } from '@/lib/auth';
import { db, tx } from '@/lib/db';
import { route } from '@/lib/route';

// Demo only: wipe one container's voyage so the story can be shown again.
async function handlePOST(req: Request) {
  try {
    requireOperator(req);
  } catch (e) {
    return authError(e)!;
  }
  const { container = 'MSKU1234567', preset } = await req.json().catch(() => ({}));
  // "failure": the second demo take. The voyage starts normally (clean handovers in Colombo), then the compressor dies at sea on day 4.
  const failure = preset === 'failure';
  const nonce = Date.now();
  tx(() => {
    for (const t of [
      'readings',
      'attestations',
      'trusted',
      'events',
      'agreements',
      'handovers',
      'summaries',
      'sat_pings',
      'midnight_proofs',
      'reefer_telemetry',
      'manual_readings',
    ]) {
      db.prepare(`DELETE FROM ${t} WHERE container=?`).run(container);
    }
    const row = db.prepare('SELECT json FROM control WHERE container=?').get(container) as
      { json: string } | undefined;
    const next = {
      ...(row ? JSON.parse(row.json) : {}),
      scenario: 'normal',
      fault: 'none',
      offline: false,
      paused: false,
      reset: nonce,
      failAtDay: failure ? 4 : null,
      ...(failure ? { speed: 120 } : {}),
    };
    db.prepare(
      'INSERT INTO control (container, json) VALUES (?, ?) ON CONFLICT(container) DO UPDATE SET json=excluded.json'
    ).run(container, JSON.stringify(next));
  });
  return Response.json({ ok: true, reset: nonce });
}

export const POST = route('sim/reset', handlePOST);
