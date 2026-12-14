import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import 'server-only';
import { db, tx } from './db';
import { PARTIES, type Role } from './roles';

// Accounts, one-time invite codes and sign-in sessions.
// Each company (seller, forwarder, buyer, insurer) has one account; the operator runs the site and invites them.
// A passkey belongs to one account, and the server takes the role from the session, never from the request body.

export type AccountRole = Role | 'operator';
export interface Account {
  id: string;
  role: AccountRole;
  org: string;
}

export const ORG: Record<AccountRole, string> = {
  ...Object.fromEntries(Object.entries(PARTIES).map(([r, p]) => [r, p.org])),
  operator: 'Beluga operator',
} as Record<AccountRole, string>;
export const ROLE_NAME: Record<AccountRole, string> = {
  ...Object.fromEntries(Object.entries(PARTIES).map(([r, p]) => [r, p.name])),
  operator: 'Operator',
} as Record<AccountRole, string>;

const COOKIE = 'beluga_session';
const SESSION_DAYS = 14;
const INVITE_DAYS = 7;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const now = () => new Date().toISOString();
const later = (days: number) => new Date(Date.now() + days * 864e5).toISOString();

// ---- invite codes -------------------------------------------------------------------------------

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
function newCode() {
  const b = randomBytes(8);
  const c = [...b].map((x) => ALPHABET[x % ALPHABET.length]).join('');
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
export const normCode = (code: string) =>
  code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^(.{4})(.+)$/, '$1-$2');

export function createInvite(role: AccountRole): string {
  const code = newCode();
  db.prepare('INSERT INTO invites (code, role, created_at, expires_at) VALUES (?,?,?,?)').run(
    code,
    role,
    now(),
    later(INVITE_DAYS)
  );
  return code;
}

/** The invite if it can still be used: not used and not expired. */
/** BELUGA_OPERATOR_CODE is a standing code for rehearsals and tests: it can add operator devices again and again. Leave it unset in real use. */
const standing = (code: string) =>
  !!process.env.BELUGA_OPERATOR_CODE &&
  normCode(process.env.BELUGA_OPERATOR_CODE) === normCode(code);

export function openInvite(code: string): { code: string; role: AccountRole } | null {
  if (standing(code)) return { code: normCode(code), role: 'operator' };
  const row = db
    .prepare('SELECT code, role, expires_at, used_at FROM invites WHERE code=?')
    .get(normCode(code)) as
    { code: string; role: AccountRole; expires_at: string; used_at: string | null } | undefined;
  if (!row || row.used_at || row.expires_at < now()) return null;
  return { code: row.code, role: row.role };
}

export function listInvites() {
  return db
    .prepare(
      'SELECT code, role, created_at, expires_at, used_at FROM invites ORDER BY created_at DESC LIMIT 50'
    )
    .all() as {
    code: string;
    role: AccountRole;
    created_at: string;
    expires_at: string;
    used_at: string | null;
  }[];
}

/**
 * First start: makes sure someone can become the operator. BELUGA_OPERATOR_CODE fixes the code (for tests and
 * rehearsals); otherwise a random one is printed in the server log.
 */
export const hasOperator = () => !!db.prepare("SELECT 1 FROM accounts WHERE role='operator'").get();

export function ensureOperatorInvite() {
  if (db.prepare("SELECT 1 FROM accounts WHERE role='operator'").get()) return;
  const fixed = process.env.BELUGA_OPERATOR_CODE
    ? normCode(process.env.BELUGA_OPERATOR_CODE)
    : null;
  if (fixed) return;
  const open = db
    .prepare("SELECT code FROM invites WHERE role='operator' AND used_at IS NULL AND expires_at>?")
    .get(now()) as { code: string } | undefined;
  const code = open?.code ?? createInvite('operator');
  // Plain console on purpose: the person starting the app must see this code (the logger hides codes).
  console.log(
    `\n  Beluga operator setup code: ${code}\n  Open /signin and enter it to create the operator account.\n`
  );
}

// ---- accounts -----------------------------------------------------------------------------------

export function accountForInvite(code: string): Account {
  const inv = openInvite(code);
  if (!inv)
    throw new Error('This invite code is not valid any more. Ask the operator for a new one.');
  const existing = db.prepare('SELECT id, role, org FROM accounts WHERE role=?').get(inv.role) as
    Account | undefined;
  // A second invite for the same company adds a device to the existing account.
  return existing ?? { id: randomUUID(), role: inv.role, org: ORG[inv.role] };
}

export function useInvite(code: string, account: Account) {
  tx(() => {
    db.prepare('INSERT OR IGNORE INTO accounts (id, role, org, created_at) VALUES (?,?,?,?)').run(
      account.id,
      account.role,
      account.org,
      now()
    );
    if (standing(code)) return;
    const r = db
      .prepare('UPDATE invites SET used_at=?, account_id=? WHERE code=? AND used_at IS NULL')
      .run(now(), account.id, normCode(code));
    if (r.changes !== 1) throw new Error('This invite code was just used');
  });
}

export function getAccount(id: string): Account | null {
  return (
    (db.prepare('SELECT id, role, org FROM accounts WHERE id=?').get(id) as Account | undefined) ??
    null
  );
}

export function listAccounts() {
  return db
    .prepare(
      `SELECT a.id, a.role, a.org, a.created_at, (SELECT COUNT(*) FROM passkeys p WHERE p.account_id=a.id) devices
    FROM accounts a ORDER BY a.created_at`
    )
    .all() as unknown as (Account & { created_at: string; devices: number })[];
}

/** Locks an account out: its passkeys and sessions are deleted. It can be invited again. */
export function revokeAccount(id: string) {
  tx(() => {
    db.prepare('DELETE FROM passkeys WHERE account_id=?').run(id);
    db.prepare('DELETE FROM sessions WHERE account_id=?').run(id);
    db.prepare("DELETE FROM accounts WHERE id=? AND role<>'operator'").run(id);
  });
}

// ---- demo mode ----------------------------------------------------------------------------------

/** BELUGA_DEMO_MODE=1 (hosted demo for judges): one-click sign-in as any company, steps need no fingerprint. */
export const demoMode = () => process.env.BELUGA_DEMO_MODE === '1';
export const DEMO_ROLES: AccountRole[] = ['seller', 'forwarder', 'buyer', 'insurer', 'operator'];

/** The account for a role, created on first use. Only in demo mode. */
export function demoAccount(role: string): Account {
  if (!demoMode()) throw new AuthError('Demo sign-in is off on this site', 403);
  if (!DEMO_ROLES.includes(role as AccountRole)) throw new Error('Unknown role');
  const r = role as AccountRole;
  const existing = db.prepare('SELECT id, role, org FROM accounts WHERE role=?').get(r) as
    Account | undefined;
  if (existing) return existing;
  const a = { id: randomUUID(), role: r, org: ORG[r] };
  db.prepare('INSERT INTO accounts (id, role, org, created_at) VALUES (?,?,?,?)').run(
    a.id,
    a.role,
    a.org,
    now()
  );
  return a;
}

// ---- sessions -----------------------------------------------------------------------------------

/** Starts a session and returns the Set-Cookie header value. */
export function startSession(req: Request, accountId: string): string {
  const token = randomBytes(32).toString('base64url');
  db.prepare(
    'INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?,?,?,?)'
  ).run(sha(token), accountId, now(), later(SESSION_DAYS));
  const secure = new URL(req.headers.get('origin') ?? req.url).protocol === 'https:';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
}

export function endSession(token: string | undefined): string {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token));
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function accountForToken(token: string | undefined): Account | null {
  if (!token) return null;
  const row = db
    .prepare('SELECT account_id FROM sessions WHERE token_hash=? AND expires_at>?')
    .get(sha(token), now()) as { account_id: string } | undefined;
  return row ? getAccount(row.account_id) : null;
}

export function cookieToken(req: Request): string | undefined {
  return (req.headers.get('cookie') ?? '')
    .split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
}

/** For route handlers: the signed-in account, or null. */
export function accountFromRequest(req: Request): Account | null {
  return accountForToken(cookieToken(req));
}

/** For pages: the signed-in account, or a redirect to the sign-in page. */
export async function requireAccountPage(next: string): Promise<Account> {
  const a = accountForToken((await cookies()).get(COOKIE)?.value);
  if (!a) redirect(`/signin?next=${encodeURIComponent(next)}`);
  return a;
}

export async function currentAccount(): Promise<Account | null> {
  return accountForToken((await cookies()).get(COOKIE)?.value);
}

// ---- API guards ---------------------------------------------------------------------------------

export class AuthError extends Error {
  constructor(
    message: string,
    public status = 401
  ) {
    super(message);
  }
}

/** Scripts (pnpm field-tests, pnpm prove --post) send BELUGA_OPERATOR_TOKEN in x-beluga-token instead of a session. */
function hasOperatorToken(req: Request) {
  const want = process.env.BELUGA_OPERATOR_TOKEN;
  const got = req.headers.get('x-beluga-token');
  if (!want || !got || want.length !== got.length) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(got));
}

/** Any signed-in party (or the operator token). Returns null for the token. */
export function requireAccount(req: Request): Account | null {
  if (hasOperatorToken(req)) return null;
  const a = accountFromRequest(req);
  if (!a) throw new AuthError('Sign in first');
  return a;
}

export function requireOperator(req: Request) {
  if (hasOperatorToken(req)) return;
  const a = accountFromRequest(req);
  if (!a) throw new AuthError('Sign in first');
  if (a.role !== 'operator') throw new AuthError('Only the operator can do this', 403);
}

export function authError(e: unknown): Response | null {
  return e instanceof AuthError ? Response.json({ error: e.message }, { status: e.status }) : null;
}
