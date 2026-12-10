import { registerNodes } from '@/lib/ingest';
import { route } from '@/lib/route';

async function handlePOST(req: Request) {
  const { container, nodes } = await req.json();
  if (typeof container !== 'string' || !nodes)
    return Response.json({ error: 'container and nodes required' }, { status: 400 });
  registerNodes(container, nodes);
  return Response.json({ ok: true });
}

export const POST = route('nodes', handlePOST);
