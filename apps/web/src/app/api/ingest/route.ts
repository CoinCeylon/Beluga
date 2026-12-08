import { ingest } from "@/lib/ingest";

export async function POST(req: Request) {
  const body = await req.json();
  const readings = Array.isArray(body) ? body : body.readings ?? [];
  const attestations = Array.isArray(body) ? [] : body.attestations ?? [];
  return Response.json(ingest(readings, attestations));
}
