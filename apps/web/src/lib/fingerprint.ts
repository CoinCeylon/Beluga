'use client';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { rememberMethod, signInMethod, walletConfirm } from './cardano';

async function call(body: object) {
  const res = await fetch('/api/auth', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error ?? 'Sign-in error');
  return j;
}

/** Confirm an action with the signed-in account's own fingerprint. Returns the assertion to send with the action. */
export async function fingerprint() {
  return startAuthentication({ optionsJSON: await call({ step: 'act-options' }) });
}

/** Proof for one step, the same way this browser signed in: `{ assertion }` (fingerprint) or `{ walletProof }`. */
export async function confirmStep(): Promise<
  { assertion: unknown } | { walletProof: unknown } | { demo: true }
> {
  const m = signInMethod();
  if (m === 'demo') return { demo: true };
  return m === 'wallet'
    ? { walletProof: await walletConfirm() }
    : { assertion: await fingerprint() };
}

/** Hosted demo for judges: sign in as one company with no fingerprint (only when the site allows it). */
export async function demoSignIn(role: string) {
  await call({ step: 'demo', role });
  rememberMethod('demo');
}

/** What an invite code is for, before enrolling. */
export const checkInvite = (code: string) =>
  call({ step: 'invite', code }) as Promise<{ role: string; roleName: string; org: string }>;

/** Create this device's passkey for the invited account and sign in. */
export async function enrol(code: string): Promise<string> {
  const optionsJSON = await call({ step: 'enrol-options', code });
  const response = await startRegistration({ optionsJSON });
  const role = (await call({ step: 'enrol', code, response })).role;
  rememberMethod('passkey');
  return role;
}

/** Sign in with a passkey already on this device (the phone shows which account). */
export async function signIn() {
  const { nonce, options } = await call({ step: 'signin-options' });
  const response = await startAuthentication({ optionsJSON: options });
  await call({ step: 'signin', nonce, response });
  rememberMethod('passkey');
}

export const signOut = () => call({ step: 'signout' });
export const me = () =>
  call({ step: 'me' }) as Promise<{
    account: null | { id: string; role: string; roleName: string; org: string };
  }>;
