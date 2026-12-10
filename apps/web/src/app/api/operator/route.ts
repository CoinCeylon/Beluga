import {
  authError,
  createInvite,
  listAccounts,
  listInvites,
  requireOperator,
  revokeAccount,
  type AccountRole,
} from '@/lib/auth';
import { log } from '@/lib/log';
import { route } from '@/lib/route';

const INVITABLE: AccountRole[] = ['seller', 'forwarder', 'buyer', 'insurer', 'operator'];

async function handleGET(req: Request) {
  try {
    requireOperator(req);
  } catch (e) {
    return authError(e)!;
  }
  return Response.json({ accounts: listAccounts(), invites: listInvites() });
}

// POST { action: "invite", role } | { action: "revoke", accountId }
async function handlePOST(req: Request) {
  try {
    requireOperator(req);
  } catch (e) {
    return authError(e)!;
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    role?: AccountRole;
    accountId?: string;
  };
  if (body.action === 'invite' && body.role && INVITABLE.includes(body.role)) {
    log.info('invite created', { role: body.role });
    return Response.json({ code: createInvite(body.role) });
  }
  if (body.action === 'revoke' && body.accountId) {
    revokeAccount(body.accountId);
    log.info('access removed', { account: body.accountId });
    return Response.json({ ok: true });
  }
  return Response.json({ error: 'Unknown action' }, { status: 400 });
}

export const GET = route('operator', handleGET);
export const POST = route('operator', handlePOST);
