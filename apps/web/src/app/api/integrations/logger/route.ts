import { authError, AuthError, requireAccount, ROLE_NAME } from '@/lib/auth';
import { importLogger } from '@/lib/reefer';
import { route } from '@/lib/route';

// POST text/csv with ?container=...&name=file.csv. Any signed-in company except the insurer can add its logger's file.
async function handlePOST(req: Request) {
  try {
    const account = requireAccount(req);
    if (account?.role === 'insurer') throw new AuthError('The insurer can only view', 403);
    const url = new URL(req.url);
    const container = url.searchParams.get('container') ?? '';
    if (!/^[A-Z]{4}\d{7}$/.test(container)) throw new Error('Which container is this file for?');
    const text = await req.text();
    if (text.length > 2_000_000) throw new Error('That file is over 2 MB');
    return Response.json(
      importLogger(
        container,
        url.searchParams.get('name') ?? 'logger.csv',
        text,
        account ? ROLE_NAME[account.role] : 'A script'
      )
    );
  } catch (e) {
    return authError(e) ?? Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

export const POST = route('integrations/logger', handlePOST);
