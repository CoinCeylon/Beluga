import { registerNodes } from '@/lib/ingest';

export async function POST(req: Request) {
  const { container, nodes } = await req.json();
  if (typeof container !== 'string' || !nodes)
    return Response.json({ error: 'container and nodes required' }, { status: 400 });
  registerNodes(container, nodes);
  return Response.json({ ok: true });
}
