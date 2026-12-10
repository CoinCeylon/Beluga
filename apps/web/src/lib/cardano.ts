'use client';
// CIP-30: the standard way a web page talks to a Cardano wallet extension (Lace, Eternl, Nami, ...).
// The page never sees a key: it asks the wallet to sign, and the wallet shows the person what they sign.

export type Cip30Api = {
  getNetworkId(): Promise<number>;
  getChangeAddress(): Promise<string>;
  signData(address: string, payload: string): Promise<{ signature: string; key: string }>;
  signTx(tx: string, partialSign?: boolean): Promise<string>;
};
type Provider = { name: string; icon: string; apiVersion?: string; enable(): Promise<Cip30Api> };
const injected = () =>
  typeof window === 'undefined'
    ? undefined
    : (window as unknown as { cardano?: Record<string, Provider | undefined> }).cardano;

const KEY = 'beluga-wallet';

export function availableWallets(): { id: string; name: string; icon: string }[] {
  const c = injected();
  if (!c) return [];
  return Object.entries(c)
    .filter(([, p]) => p && typeof p.enable === 'function' && p.name)
    .map(([id, p]) => ({ id, name: p!.name, icon: p!.icon }));
}

async function open(id?: string) {
  const key = id ?? localStorage.getItem(KEY) ?? availableWallets()[0]?.id;
  const p = key ? injected()?.[key] : undefined;
  if (!p) throw new Error('Open the wallet extension you linked, or link a wallet again');
  const api = await p.enable();
  if ((await api.getNetworkId()) !== 0)
    throw new Error('Switch your wallet to the Preprod test network');
  localStorage.setItem(KEY, key!);
  return api;
}

async function post(body: object) {
  const r = await fetch('/api/wallet', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}

/** Prove this company holds the wallet (it signs a one-time message), then save it as its payment wallet. */
export async function linkWallet(id: string): Promise<string> {
  const api = await open(id);
  const address = await api.getChangeAddress();
  const { nonce } = await post({ step: 'nonce' });
  const signature = await api.signData(address, nonce);
  return (await post({ step: 'link', address, signature })).wallet.address;
}

export const unlinkWallet = () => post({ step: 'unlink' });

/** Ask the linked wallet to sign a transaction Beluga built. Returns the wallet's witness set. */
export async function signInWallet(unsigned: string) {
  const api = await open();
  return api.signTx(unsigned, true);
}

async function auth(body: object) {
  const r = await fetch('/api/auth', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? 'Sign-in error');
  return j;
}

/** The wallet signs a one-time message from the server: proof that whoever is here holds it. */
async function prove(walletId: string | undefined, step: 'wallet-nonce' | 'act-wallet-nonce') {
  const api = await open(walletId);
  const address = await api.getChangeAddress();
  const { id, nonce } = await auth({ step });
  const signature = await api.signData(address, nonce);
  return { id, address, signature };
}

const METHOD = 'beluga-auth';
/** How this browser signed in, so each step is confirmed the same way (fingerprint or wallet). */
export const signInMethod = () =>
  typeof window !== 'undefined' && localStorage.getItem(METHOD) === 'wallet' ? 'wallet' : 'passkey';
export const rememberMethod = (m: 'wallet' | 'passkey') => localStorage.setItem(METHOD, m);

/** Sign in with a wallet the company already linked. */
export async function walletSignIn(walletId: string) {
  await auth({ step: 'wallet-signin', proof: await prove(walletId, 'wallet-nonce') });
  rememberMethod('wallet');
}

/** Set up the invited account with a wallet instead of a fingerprint. It also becomes the payment wallet. */
export async function walletEnrol(code: string, walletId: string): Promise<string> {
  const j = await auth({
    step: 'wallet-enrol',
    code,
    proof: await prove(walletId, 'wallet-nonce'),
  });
  rememberMethod('wallet');
  return j.role;
}

/** Confirm one step with the linked wallet. */
export const walletConfirm = () => prove(undefined, 'act-wallet-nonce');
