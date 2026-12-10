import { authError, requireOperator } from '@/lib/auth';
import { db } from '@/lib/db';
import { route } from '@/lib/route';

const DEFAULT = { scenario: 'normal', fault: 'none', offline: false, paused: false, speed: 30 };

function read(container: string) {
  const row = db.prepare('SELECT json FROM control WHERE container=?').get(container) as
    { json: string } | undefined;
  return { ...DEFAULT, ...(row ? JSON.parse(row.json) : {}) };
}

async function handleGET(req: Request) {
  const container = new URL(req.url).searchParams.get('container') ?? 'MSKU1234567';
  return Response.json(read(container));
}

// GET stays open: the nodes poll it. Changing the demo is for the operator only.
async function handlePOST(req: Request) {
  try {
    requireOperator(req);
  } catch (e) {
    return authError(e)!;
  }
  const { container = 'MSKU1234567', ...patch } = await req.json();
  const next = { ...read(container), ...patch };
  db.prepare(
    'INSERT INTO control (container, json) VALUES (?, ?) ON CONFLICT(container) DO UPDATE SET json=excluded.json'
  ).run(container, JSON.stringify(next));
  return Response.json(next);
}

export const GET = route('sim/control', handleGET);
export const POST = route('sim/control', handlePOST);
