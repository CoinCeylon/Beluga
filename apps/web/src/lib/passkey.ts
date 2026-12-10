import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import 'server-only';
import { db } from './db';

// Passkeys (phone fingerprint, face or PIN). Each passkey belongs to exactly one account.
// Challenges are kept per key ("reg:<invite>", "signin:<nonce>", "act:<account>") and used once.
const g = globalThis as unknown as { __challenges?: Map<string, string> };
const challenges = (g.__challenges ??= new Map());

type Row = {
  id: string;
  account_id: string;
  public_key: string;
  counter: number;
  transports: string | null;
};

export function rp(req: Request) {
  const origin = req.headers.get('origin') ?? new URL(req.url).origin;
  return { origin, rpID: new URL(origin).hostname };
}

const credsOf = (accountId: string) =>
  db
    .prepare(
      'SELECT id, account_id, public_key, counter, transports FROM passkeys WHERE account_id=?'
    )
    .all(accountId) as Row[];
const byId = (id: string) =>
  db
    .prepare(
      'SELECT id, account_id, public_key, counter, transports FROM passkeys WHERE id=? AND account_id IS NOT NULL'
    )
    .get(id) as Row | undefined;
const transports = (r: Row) => (r.transports ? JSON.parse(r.transports) : undefined);

export async function registrationOptions(
  req: Request,
  key: string,
  user: { id: string; name: string; display: string }
) {
  const { rpID } = rp(req);
  const opts = await generateRegistrationOptions({
    rpName: 'Beluga',
    rpID,
    userID: new TextEncoder().encode(user.id),
    userName: user.name,
    userDisplayName: user.display,
    attestationType: 'none',
    excludeCredentials: credsOf(user.id).map((c) => ({ id: c.id })),
    // Resident key: the phone remembers the account, so signing in needs no user name.
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  challenges.set(`reg:${key}`, opts.challenge);
  return opts;
}

/** Verifies a new passkey and stores it for `accountId`. */
export async function savePasskey(
  req: Request,
  key: string,
  accountId: string,
  response: RegistrationResponseJSON
) {
  const { origin, rpID } = rp(req);
  const v = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenges.get(`reg:${key}`) ?? '',
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  challenges.delete(`reg:${key}`);
  if (!v.verified) throw new Error('Passkey registration failed');
  const c = v.registrationInfo.credential;
  if (byId(c.id)) throw new Error('This passkey already belongs to an account');
  db.prepare(
    'INSERT INTO passkeys (id, role, account_id, public_key, counter, transports, created_at) VALUES (?,?,?,?,?,?,?)'
  ).run(
    c.id,
    '',
    accountId,
    Buffer.from(c.publicKey).toString('base64url'),
    c.counter,
    JSON.stringify(c.transports ?? []),
    new Date().toISOString()
  );
}

/** Options for a fingerprint check. With an account: only its passkeys. Without: any passkey this site knows (sign-in). */
export async function authenticationOptions(req: Request, key: string, accountId?: string) {
  const { rpID } = rp(req);
  const opts = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    allowCredentials: accountId
      ? credsOf(accountId).map((c) => ({ id: c.id, transports: transports(c) }))
      : [],
  });
  challenges.set(key, opts.challenge);
  return opts;
}

/** Verifies a fresh, user-verified assertion and returns the account it belongs to. */
export async function verifyPasskey(
  req: Request,
  key: string,
  response: AuthenticationResponseJSON | undefined
): Promise<string> {
  if (!response) throw new Error('Fingerprint confirmation required');
  const row = byId(response.id);
  const expectedChallenge = challenges.get(key) ?? '';
  challenges.delete(key);
  if (!row) throw new Error('This passkey is not registered here');
  const { origin, rpID } = rp(req);
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: row.id,
      publicKey: Buffer.from(row.public_key, 'base64url'),
      counter: row.counter,
      transports: transports(row),
    },
    requireUserVerification: true,
  });
  if (!v.verified) throw new Error('Fingerprint confirmation failed');
  db.prepare('UPDATE passkeys SET counter=? WHERE id=?').run(
    v.authenticationInfo.newCounter,
    row.id
  );
  return row.account_id;
}
