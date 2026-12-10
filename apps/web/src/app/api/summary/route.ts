import { addSummarySig, pendingSummary } from '@/lib/workflow';

// Nodes poll this, recompute the summary from their own logs, and post a signature if it matches.
export async function GET(req: Request) {
  const container = new URL(req.url).searchParams.get('container') ?? '';
  return Response.json(pendingSummary(container));
}

export async function POST(req: Request) {
  const { container, node, signature } = await req.json();
  try {
    addSummarySig(container, node, signature);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
