import 'server-only';
import { chain, walletInfo } from './chainctx';
import { db } from './db';
import type { Role } from './roles';

type Row = Record<string, unknown>;
export type PartyWallet = { address: string; pkh: string; own: boolean };

const g = globalThis as unknown as { __walletNonces?: Map<string, { nonce: string; exp: number }> };
const nonces = (g.__walletNonces ??= new Map());

export function linkedWallet(accountId: string): { address: string; linked_at: string } | null {
  const r = db
    .prepare('SELECT wallet_address, wallet_linked_at FROM accounts WHERE id=?')
    .get(accountId) as Row | undefined;
  return r?.wallet_address
    ? { address: String(r.wallet_address), linked_at: String(r.wallet_linked_at) }
    : null;
}

export async function walletNonce(accountId: string) {
  const { linkNonce } = await chain();
  const nonce = linkNonce(accountId);
  nonces.set(accountId, { nonce, exp: Date.now() + 5 * 60_000 });
  return nonce;
}

/** Save the company's own wallet once it has proved, by signing our one-time message, that it holds it. */
export async function linkWallet(
  accountId: string,
  address: string,
  signature: { signature: string; key: string }
) {
  const n = nonces.get(accountId);
  nonces.delete(accountId);
  if (!n || n.exp < Date.now()) throw new Error('That took too long. Try again');
  const { verifyWalletLink } = await chain();
  const w = await verifyWalletLink(n.nonce, address, signature);
  const taken = db
    .prepare('SELECT id FROM accounts WHERE wallet_pkh=? AND id<>?')
    .get(w.pkh, accountId);
  if (taken) throw new Error('Another company already uses this wallet');
  db.prepare(
    'UPDATE accounts SET wallet_address=?, wallet_pkh=?, wallet_linked_at=? WHERE id=?'
  ).run(w.address, w.pkh, new Date().toISOString(), accountId);
  return w;
}

export function unlinkWallet(accountId: string) {
  db.prepare(
    'UPDATE accounts SET wallet_address=NULL, wallet_pkh=NULL, wallet_linked_at=NULL WHERE id=?'
  ).run(accountId);
}

/** The wallet a party signs and gets paid with: its own if linked, else the demo wallet from .env. */
export async function partyWallet(role: Exclude<Role, 'insurer'>): Promise<PartyWallet | null> {
  const r = db
    .prepare(
      'SELECT wallet_address, wallet_pkh FROM accounts WHERE role=? AND wallet_address IS NOT NULL ORDER BY wallet_linked_at DESC'
    )
    .get(role) as Row | undefined;
  if (r) return { address: String(r.wallet_address), pkh: String(r.wallet_pkh), own: true };
  const demo = await walletInfo(role);
  return demo ? { ...demo, own: false } : null;
}

// ---- Transactions waiting for a signature in the party's own wallet ----
// The server builds the body and keeps it; the browser wallet only returns its witnesses, so a page
// can't swap in a different transaction.
export type PendingTx = {
  kind: 'lock' | 'settle';
  accountId: string;
  unsigned: string;
  meta: Record<string, number>;
  exp: number;
};
const gp = globalThis as unknown as { __pendingTx?: Map<string, PendingTx> };
const pending = (gp.__pendingTx ??= new Map());

export function holdForSignature(container: string, p: Omit<PendingTx, 'exp'>) {
  pending.set(container, { ...p, exp: Date.now() + 10 * 60_000 });
}

export function takePending(container: string, accountId: string): PendingTx {
  const p = pending.get(container);
  if (!p || p.exp < Date.now() || p.accountId !== accountId)
    throw new Error('Nothing is waiting for your wallet. Press the button again');
  pending.delete(container);
  return p;
}
