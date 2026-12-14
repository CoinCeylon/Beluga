import {
  accountForInvite,
  accountFromRequest,
  cookieToken,
  demoAccount,
  endSession,
  ensureOperatorInvite,
  normCode,
  openInvite,
  ROLE_NAME,
  startSession,
  useInvite,
  type Account,
} from '@/lib/auth';
import { db } from '@/lib/db';
import { log } from '@/lib/log';
import {
  authenticationOptions,
  registrationOptions,
  savePasskey,
  verifyPasskey,
} from '@/lib/passkey';
import { route } from '@/lib/route';
import {
  accountIdForWallet,
  saveWallet,
  verifyWalletProof,
  walletChallenge,
  type WalletProof,
} from '@/lib/wallets';
import { randomBytes } from 'node:crypto';

// Sign-up with an invite code, sign-in with a passkey, sign-out.
// POST { step: "me" | "invite" | "enrol-options" | "enrol" | "signin-options" | "signin" | "act-options" | "signout", ... }
const g = globalThis as unknown as { __pendingEnrol?: Map<string, Account> };
const pending = (g.__pendingEnrol ??= new Map());

async function handlePOST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    step?: string;
    code?: string;
    nonce?: string;
    response?: never;
    proof?: Partial<WalletProof>;
  };
  try {
    switch (body.step) {
      case 'me': {
        ensureOperatorInvite();
        const a = accountFromRequest(req);
        return Response.json({ account: a && { ...a, roleName: ROLE_NAME[a.role] } });
      }
      case 'invite': {
        const inv = openInvite(body.code ?? '');
        if (!inv)
          throw new Error(
            'This invite code is not valid. Check it, or ask the operator for a new one.'
          );
        const a = accountForInvite(inv.code);
        return Response.json({ role: a.role, roleName: ROLE_NAME[a.role], org: a.org });
      }
      case 'enrol-options': {
        const a = accountForInvite(body.code ?? '');
        const key = normCode(body.code ?? '');
        pending.set(key, a);
        return Response.json(
          await registrationOptions(req, key, {
            id: a.id,
            name: `${a.org} (${ROLE_NAME[a.role]})`,
            display: a.org,
          })
        );
      }
      case 'enrol': {
        const key = normCode(body.code ?? '');
        const a = pending.get(key);
        if (!a) throw new Error('Start again: enter the invite code');
        pending.delete(key);
        await savePasskey(req, key, a.id, body.response!);
        try {
          useInvite(body.code!, a);
        } catch (e) {
          db.prepare(
            'DELETE FROM passkeys WHERE account_id=? AND NOT EXISTS (SELECT 1 FROM accounts WHERE id=?)'
          ).run(a.id, a.id);
          throw e;
        }
        log.info('account set up with a fingerprint', { account: a.id, role: a.role });
        return Response.json(
          { ok: true, role: a.role },
          { headers: { 'set-cookie': startSession(req, a.id) } }
        );
      }
      case 'signin-options': {
        const nonce = randomBytes(12).toString('base64url');
        return Response.json({
          nonce,
          options: await authenticationOptions(req, `signin:${nonce}`),
        });
      }
      case 'signin': {
        const id = await verifyPasskey(req, `signin:${body.nonce}`, body.response);
        log.info('signed in with a fingerprint', { account: id });
        return Response.json({ ok: true }, { headers: { 'set-cookie': startSession(req, id) } });
      }
      // Second option beside a fingerprint: a Cardano wallet (CIP-30) signs a one-time message.
      case 'wallet-nonce':
        return Response.json(await walletChallenge(null));
      case 'wallet-signin': {
        const w = await verifyWalletProof(body.proof, null);
        const id = accountIdForWallet(w.pkh);
        if (!id)
          throw new Error(
            'No Beluga account uses this wallet yet. Sign in with your fingerprint and link the wallet on the Shipment page, or set up with an invite code.'
          );
        log.info('signed in with a wallet', { account: id });
        return Response.json({ ok: true }, { headers: { 'set-cookie': startSession(req, id) } });
      }
      case 'wallet-enrol': {
        const w = await verifyWalletProof(body.proof, null);
        const a = accountForInvite(body.code ?? '');
        const other = accountIdForWallet(w.pkh);
        if (other && other !== a.id) throw new Error('Another company already uses this wallet');
        useInvite(body.code!, a);
        saveWallet(a.id, w);
        log.info('account set up with a wallet', { account: a.id, role: a.role });
        return Response.json(
          { ok: true, role: a.role },
          { headers: { 'set-cookie': startSession(req, a.id) } }
        );
      }
      case 'act-wallet-nonce': {
        const a = accountFromRequest(req);
        if (!a) return Response.json({ error: 'Sign in first' }, { status: 401 });
        return Response.json(await walletChallenge(a.id));
      }
      case 'act-options': {
        const a = accountFromRequest(req);
        if (!a) return Response.json({ error: 'Sign in first' }, { status: 401 });
        return Response.json(await authenticationOptions(req, `act:${a.id}`, a.id));
      }
      // Hosted demo for judges (BELUGA_DEMO_MODE=1): sign in as any company with one click.
      case 'demo': {
        const a = demoAccount(String((body as { role?: string }).role ?? ''));
        log.info('demo sign-in', { account: a.id, role: a.role });
        return Response.json(
          { ok: true, role: a.role },
          { headers: { 'set-cookie': startSession(req, a.id) } }
        );
      }
      case 'signout':
        return Response.json(
          { ok: true },
          { headers: { 'set-cookie': endSession(cookieToken(req)) } }
        );
      default:
        return Response.json({ error: 'unknown step' }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

export const POST = route('auth', handlePOST);
