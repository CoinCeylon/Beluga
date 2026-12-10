import { containerSnapshot } from "@/lib/queries";
import { authError, requireAccount } from "@/lib/auth";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try { requireAccount(req); } catch (e) { return authError(e)!; }
  const { id } = await ctx.params;
  return Response.json(containerSnapshot(id));
}
