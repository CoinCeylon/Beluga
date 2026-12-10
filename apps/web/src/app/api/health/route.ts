import { chainEnabled } from '@/lib/chainctx';
import { db } from '@/lib/db';
import { route } from '@/lib/route';

const started = Date.now();

/** Liveness and readiness for a monitor or the tunnel: the database answers, and which mode the chain is in. */
async function handleGET() {
  let database = 'ok';
  try {
    db.prepare('SELECT 1').get();
  } catch {
    database = 'down';
  }
  const ok = database === 'ok';
  return Response.json(
    {
      ok,
      database,
      cardano: chainEnabled() ? 'preprod' : 'test mode (off chain)',
      uptimeS: Math.round((Date.now() - started) / 1000),
      version: process.env.npm_package_version ?? null,
    },
    { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } }
  );
}

export const GET = route('health', handleGET);
