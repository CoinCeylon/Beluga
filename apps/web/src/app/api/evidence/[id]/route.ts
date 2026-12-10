import { authError, requireAccount } from '@/lib/auth';
import { evidencePack } from '@/lib/evidence';
import { route } from '@/lib/route';
import { verifyEvidence } from '@beluga/core';

// GET /api/evidence/MSKU1234567            → download the evidence pack (JSON)
// GET /api/evidence/MSKU1234567?check=1    → the same checks the offline verifier runs
async function handleGET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    requireAccount(req);
  } catch (e) {
    return authError(e)!;
  }
  const { id } = await ctx.params;
  const pack = evidencePack(id);
  if (new URL(req.url).searchParams.has('check')) return Response.json(verifyEvidence(pack));
  return new Response(JSON.stringify(pack, null, 1), {
    headers: {
      'content-type': 'application/json',
      'content-disposition': `attachment; filename="beluga-evidence-${id}.json"`,
    },
  });
}

export const GET = route('evidence', handleGET);
