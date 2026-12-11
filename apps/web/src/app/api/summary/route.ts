import { route } from '@/lib/route';
import { addSummarySig, pendingSummary, witnessLevelOf } from '@/lib/workflow';

// Nodes poll this, recompute the summary from their own logs, and post a signature if it matches.
async function handleGET(req: Request) {
  const container = new URL(req.url).searchParams.get('container') ?? '';
  // Below level 3 the sensors are a second witness and are not asked to sign.
  if (witnessLevelOf(container) < 3) return Response.json(null);
  return Response.json(pendingSummary(container));
}

async function handlePOST(req: Request) {
  const { container, node, signature } = await req.json();
  try {
    addSummarySig(container, node, signature);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

export const GET = route('summary', handleGET);
export const POST = route('summary', handlePOST);
