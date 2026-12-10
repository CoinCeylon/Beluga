import { db } from '@/lib/db';
import { ingest } from '@/lib/ingest';
import { route } from '@/lib/route';

async function handlePOST(req: Request) {
  const body = await req.json();
  const readings = Array.isArray(body) ? body : (body.readings ?? []);
  const attestations = Array.isArray(body) ? [] : (body.attestations ?? []);
  // A batch sent just before "start a new voyage" would otherwise land in the new voyage and break
  // the hash chain the sensors sign at the end. Nodes tag each batch with the voyage they think is running.
  if (!Array.isArray(body) && typeof body.voyage === 'number') {
    const container = readings[0]?.container ?? attestations[0]?.container;
    const row = container
      ? (db.prepare('SELECT json FROM control WHERE container=?').get(container) as
          { json: string } | undefined)
      : undefined;
    const current = row ? Number(JSON.parse(row.json).reset ?? 0) : 0;
    if (current && body.voyage !== current) return Response.json({ stale: true, accepted: 0 });
  }
  return Response.json(ingest(readings, attestations));
}

export const POST = route('ingest', handlePOST);
