import { authError, requireAccount } from '@/lib/auth';
import { containerSnapshot } from '@/lib/queries';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireAccount(req);
  } catch (e) {
    return authError(e)!;
  }
  const { id } = await ctx.params;
  return Response.json(containerSnapshot(id));
}
