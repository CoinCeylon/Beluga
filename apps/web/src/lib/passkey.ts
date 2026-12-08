import "server-only";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { db } from "./db";
import type { Role } from "./roles";

// Phone fingerprint / face / PIN sign-off. One challenge per role at a time.
const g = globalThis as unknown as { __challenges?: Map<string, string> };
const challenges = (g.__challenges ??= new Map());

type Row = { id: string; public_key: string; counter: number; transports: string | null };

function rp(req: Request) {
  const origin = req.headers.get("origin") ?? new URL(req.url).origin;
  return { origin, rpID: new URL(origin).hostname };
}

const creds = (role: Role) => db.prepare("SELECT id, public_key, counter, transports FROM passkeys WHERE role=?").all(role) as Row[];

export function hasPasskey(role: Role) {
  return creds(role).length > 0;
}

export async function registrationOptions(req: Request, role: Role) {
  const { rpID } = rp(req);
  const opts = await generateRegistrationOptions({
    rpName: "Beluga",
    rpID,
    userName: role,
    userDisplayName: `Beluga ${role}`,
    attestationType: "none",
    excludeCredentials: creds(role).map((c) => ({ id: c.id })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });
  challenges.set(`reg:${role}`, opts.challenge);
  return opts;
}

export async function register(req: Request, role: Role, response: RegistrationResponseJSON) {
  const { origin, rpID } = rp(req);
  const v = await verifyRegistrationResponse({ response, expectedChallenge: challenges.get(`reg:${role}`) ?? "", expectedOrigin: origin, expectedRPID: rpID });
  if (!v.verified) throw new Error("Passkey registration failed");
  const c = v.registrationInfo.credential;
  db.prepare("INSERT OR REPLACE INTO passkeys (id, role, public_key, counter, transports, created_at) VALUES (?,?,?,?,?,?)")
    .run(c.id, role, Buffer.from(c.publicKey).toString("base64url"), c.counter, JSON.stringify(c.transports ?? []), new Date().toISOString());
  challenges.delete(`reg:${role}`);
}

export async function authenticationOptions(req: Request, role: Role) {
  const { rpID } = rp(req);
  const opts = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: creds(role).map((c) => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
  });
  challenges.set(`auth:${role}`, opts.challenge);
  return opts;
}

/** Throws unless `response` is a fresh, user-verified passkey assertion by `role`. */
export async function requirePasskey(req: Request, role: Role, response: AuthenticationResponseJSON | undefined) {
  if (!response) throw new Error("Fingerprint confirmation required");
  const row = creds(role).find((c) => c.id === response.id);
  if (!row) throw new Error(`This passkey is not registered for the ${role}`);
  const { origin, rpID } = rp(req);
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenges.get(`auth:${role}`) ?? "",
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: { id: row.id, publicKey: Buffer.from(row.public_key, "base64url"), counter: row.counter, transports: row.transports ? JSON.parse(row.transports) : undefined },
    requireUserVerification: true,
  });
  challenges.delete(`auth:${role}`);
  if (!v.verified) throw new Error("Fingerprint confirmation failed");
  db.prepare("UPDATE passkeys SET counter=? WHERE id=?").run(v.authenticationInfo.newCounter, row.id);
}
