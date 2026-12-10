import { db } from '@/lib/db';
import { route } from '@/lib/route';
import { satBytes, verifySatellite, type SatPing } from '@beluga/core';

// Hourly summary from the container at sea. In production it arrives over the Iridium modem;
// in the demo the simulator posts it here. At least 2 of the 3 nodes must have signed it.
async function handlePOST(req: Request) {
  const p = (await req.json()) as SatPing;
  const rows = db.prepare('SELECT node, pubkey FROM nodes WHERE container=?').all(p.c) as {
    node: string;
    pubkey: string;
  }[];
  const nodes = verifySatellite(p, Object.fromEntries(rows.map((r) => [r.node, r.pubkey])));
  if (nodes.length < 2)
    return Response.json(
      { error: 'Needs valid signatures from at least 2 nodes' },
      { status: 400 }
    );
  db.prepare(
    'INSERT OR IGNORE INTO sat_pings (container, t, json, nodes, bytes, received_at) VALUES (?,?,?,?,?,?)'
  ).run(p.c, p.t, JSON.stringify(p), nodes.join(''), satBytes(p), new Date().toISOString());
  return Response.json({ ok: true, nodes });
}

export const POST = route('satellite', handlePOST);
