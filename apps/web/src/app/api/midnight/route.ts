import { saveProofRun } from "@/lib/midnight";
import type { MidnightProofRun } from "@beluga/core";

// Receives the result of `pnpm prove <evidence.json> --post <app url>` from contracts/midnight.
export async function POST(req: Request) {
  const run = (await req.json().catch(() => null)) as MidnightProofRun;
  const r = saveProofRun(run);
  return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: 400 });
}
