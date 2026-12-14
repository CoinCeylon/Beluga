'use client';
import { toast } from 'sonner';
// CIP-30: the standard way a web page talks to a Cardano wallet extension (Lace, Eternl, Nami, ...).
// The page never sees a key: it asks the wallet to sign, and the wallet shows the person what they sign.

export type Cip30Api = {
  getNetworkId(): Promise<number>;
  getChangeAddress(): Promise<string>;
  signData(address: string, payload: string): Promise<{ signature: string; key: string }>;
  signTx(tx: string, partialSign?: boolean): Promise<string>;
};
type Provider = {
  name: string;
  icon: string;
  apiVersion?: string;
  enable(): Promise<Cip30Api>;
  isEnabled?(): Promise<boolean>;
};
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

/**
 * CIP-30 wallets reject with plain objects such as `{ code: -3, info: 'user declined' }`, not Error, so the page
 * would otherwise show nothing useful (or mistake it for a fingerprint problem). Turn any of them into a plain sentence.
 * Codes: connecting -3 refused, -4 account changed; signData 3 and signTx 2 mean the person declined.
 */
export function walletError(
  e: unknown,
  name: string,
  op: 'connect' | 'signData' | 'signTx'
): Error {
  if (e instanceof WalletError) return e;
  const o = (e && typeof e === 'object' ? e : {}) as {
    code?: number;
    info?: string;
    message?: string;
  };
  const text = String(o.info ?? o.message ?? (typeof e === 'string' ? e : ''));
  const declined =
    (op === 'connect' && o.code === -3) ||
    (op === 'signData' && o.code === 3) ||
    (op === 'signTx' && o.code === 2) ||
    /declin|reject|refus|cancel|denied|closed/i.test(text);
  if (declined)
    return new WalletError(
      op === 'connect'
        ? `${name} did not connect: the request was declined or closed. Try again and press Connect in ${name}.`
        : `You declined the request in ${name}. Nothing was signed.`
    );
  if (o.code === -4) return new WalletError(`The account in ${name} changed. Try again.`);
  if (/lock|password|unlock/i.test(text))
    return new WalletError(`Unlock ${name} first, then try again.`);
  if (text && text.length < 160) return new WalletError(`${name}: ${text}`);
  return new WalletError(
    `${name} did not answer. Open ${name}, unlock it, make sure it is on the Preprod test network and allows dApp connections, then try again.`
  );
}
export class WalletError extends Error {}

/** Wallet windows often open behind the browser. After a few seconds, say where to look instead of leaving a dead button. */
async function waitFor<T>(name: string, what: string, p: Promise<T>): Promise<T> {
  const id = `wallet-wait-${Math.random()}`;
  const hint = setTimeout(
    () =>
      toast.loading(`Waiting for ${name}…`, {
        id,
        description: `${what} If no window appeared, click the ${name} icon in the browser toolbar: its window may be behind this one.`,
        duration: Infinity,
      }),
    4000
  );
  // A wallet that never answers would leave the page waiting forever.
  const limit = new Promise<never>((_, reject) =>
    setTimeout(() => reject({ code: -2, info: '' }), 3 * 60_000)
  );
  try {
    return await Promise.race([p, limit]);
  } finally {
    clearTimeout(hint);
    toast.dismiss(id);
  }
}

// One connection per page: asking the wallet again re-opens its window each time.
let connected: { key: string; api: Cip30Api } | null = null;

async function open(id?: string) {
  const key = id ?? localStorage.getItem(KEY) ?? availableWallets()[0]?.id;
  const p = key ? injected()?.[key] : undefined;
  if (!p || !key)
    throw new WalletError('Open the wallet extension you linked, or link a wallet again');
  const name = p.name;
  if (connected?.key === key) return { api: connected.api, name };
  let api: Cip30Api;
  try {
    api = await waitFor(name, `Approve the connection in ${name}.`, p.enable());
  } catch (e) {
    throw walletError(e, name, 'connect');
  }
  let net: number;
  try {
    net = await api.getNetworkId();
  } catch (e) {
    throw walletError(e, name, 'connect');
  }
  if (net !== 0)
    throw new WalletError(`Switch ${name} to the Preprod test network, then try again.`);
  localStorage.setItem(KEY, key);
  connected = { key, api };
  return { api, name };
}

/** Run a wallet call; a stale connection (account switched, wallet locked) is dropped so the next try reconnects. */
async function use<T>(
  name: string,
  op: 'signData' | 'signTx',
  f: () => Promise<T>,
  what: string
): Promise<T> {
  try {
    return await waitFor(name, what, f());
  } catch (e) {
    connected = null;
    throw walletError(e, name, op);
  }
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
  const { api, name } = await open(id);
  const address = await api.getChangeAddress();
  const { nonce } = await post({ step: 'nonce' });
  const signature = await use(
    name,
    'signData',
    () => api.signData(address, nonce),
    'Sign the message in your wallet.'
  );
  return (await post({ step: 'link', address, signature })).wallet.address;
}

export const unlinkWallet = async () => {
  connected = null;
  return post({ step: 'unlink' });
};

/** Ask the linked wallet to sign a transaction Beluga built. Returns the wallet's witness set. */
export async function signInWallet(unsigned: string) {
  const { api, name } = await open();
  return use(name, 'signTx', () => api.signTx(unsigned, true), `Approve the payment in ${name}.`);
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
  // Ask the server for the message while the wallet connects, instead of one after the other.
  const started = Date.now();
  const challenge = auth({ step });
  challenge.catch(() => {});
  const { api, name } = await open(walletId);
  const address = await api.getChangeAddress();
  // The message is valid for 5 minutes; if connecting took most of that, get a fresh one.
  const { id, nonce } = Date.now() - started > 4 * 60_000 ? await auth({ step }) : await challenge;
  const signature = await use(
    name,
    'signData',
    () => api.signData(address, nonce),
    `Sign the one-time message in ${name}. It costs nothing and moves no money.`
  );
  return { id, address, signature };
}

const METHOD = 'beluga-auth';
/** How this browser signed in, so each step is confirmed the same way (fingerprint or wallet). */
export const signInMethod = (): 'wallet' | 'passkey' | 'demo' => {
  const m = typeof window !== 'undefined' ? localStorage.getItem(METHOD) : null;
  return m === 'wallet' || m === 'demo' ? m : 'passkey';
};
export const rememberMethod = (m: 'wallet' | 'passkey' | 'demo') => localStorage.setItem(METHOD, m);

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
