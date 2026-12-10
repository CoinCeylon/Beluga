import {
  authError,
  createInvite,
  listAccounts,
  listInvites,
  requireOperator,
  revokeAccount,
  type AccountRole,
} from '@/lib/auth';

const INVITABLE: AccountRole[] = ['seller', 'forwarder', 'buyer', 'insurer', 'operator'];

export async function GET(req: Request) {
  try {
    requireOperator(req);
  } catch (e) {
    return authError(e)!;
  }
  return Response.json({ accounts: listAccounts(), invites: listInvites() });
}

// POST { action: "invite", role } | { action: "revoke", accountId }
export async function POST(req: Request) {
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
  if (body.action === 'invite' && body.role && INVITABLE.includes(body.role))
    return Response.json({ code: createInvite(body.role) });
  if (body.action === 'revoke' && body.accountId) {
    revokeAccount(body.accountId);
    return Response.json({ ok: true });
  }
  return Response.json({ error: 'Unknown action' }, { status: 400 });
}
