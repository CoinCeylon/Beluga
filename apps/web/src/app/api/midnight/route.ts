import { authError, requireOperator } from '@/lib/auth';
import { saveProofRun } from '@/lib/midnight';
import { route } from '@/lib/route';
import type { MidnightProofRun } from '@beluga/core';

// Receives the result of `pnpm prove <evidence.json> --post <app url>` from contracts/midnight.
async function handlePOST(req: Request) {
  try {
    requireOperator(req);
  } catch (e) {
    return authError(e)!;
  }
  const run = (await req.json().catch(() => null)) as MidnightProofRun;
  const r = saveProofRun(run);
  return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: 400 });
}

export const POST = route('midnight', handlePOST);
