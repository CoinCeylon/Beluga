import type { VoyageSummary } from '@beluga/core';
import {
  KoiosProvider,
  MeshTxBuilder,
  MeshWallet,
  applyCborEncoding,
  deserializeAddress,
  resolveSlotNo,
  serializePlutusScript,
  type UTxO,
} from '@meshsdk/core';
import { addVKeyWitnessSetToTransaction } from '@meshsdk/core-cst';
import { readFileSync } from 'node:fs';

const blueprint = JSON.parse(
  readFileSync(new URL('./escrow.plutus.json', import.meta.url), 'utf8')
);
const compiled: string = blueprint.validators.find(
  (v: { title: string }) => v.title === 'escrow.escrow.spend'
).compiledCode;

export const SCRIPT_CBOR = applyCborEncoding(compiled);
export const SCRIPT_ADDRESS = serializePlutusScript(
  { code: SCRIPT_CBOR, version: 'V3' },
  undefined,
  0
).address;
export const EXPLORER = 'https://preprod.cardanoscan.io/transaction/';

export function provider() {
  const token = process.env.KOIOS_TOKEN;
  // No token: Koios public tier. (Passing a URL makes Mesh send "Bearer undefined", which Koios rejects.)
  return new KoiosProvider('preprod', (token || undefined) as string);
}

export type Role = 'buyer' | 'seller' | 'forwarder';
export const ROLES: Role[] = ['buyer', 'seller', 'forwarder'];

export async function wallet(words: string[]) {
  const p = provider();
  const w = new MeshWallet({
    networkId: 0,
    fetcher: p,
    submitter: p,
    key: { type: 'mnemonic', words },
  });
  await w.init();
  const address = await w.getChangeAddress();
  return { w, address, pkh: deserializeAddress(address).pubKeyHash };
}

// ---- One transaction at a time per wallet ----
// Koios only sees a wallet's new UTxOs once its last transaction is in a block. Building a second
// transaction before that spends inputs that are already gone, and the node rejects it. So each
// wallet's transactions queue up, and each waits for the previous one to confirm.
const g = globalThis as unknown as {
  __belugaQueues?: Map<string, Promise<unknown>>;
  __belugaLastTx?: Map<string, string>;
};
const queues = (g.__belugaQueues ??= new Map());
const lastTx = (g.__belugaLastTx ??= new Map());

export async function waitForTx(txHash: string, timeoutMs = 240_000) {
  const p = provider();
  for (const end = Date.now() + timeoutMs; Date.now() < end;) {
    try {
      await p.fetchTxInfo(txHash);
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  return false;
}

async function exclusive<T extends { txHash: string }>(
  address: string,
  fn: () => Promise<T>
): Promise<T> {
  const run = (queues.get(address) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const prev = lastTx.get(address);
      if (prev) await waitForTx(prev);
      const res = await fn();
      lastTx.set(address, res.txHash);
      return res;
    });
  queues.set(address, run);
  return run;
}

export const newMnemonic = () => MeshWallet.brew() as string[];

// ---- Plutus data, in Mesh's "JSON" format ----
type J = { int: number } | { bytes: string } | { list: J[] } | { constructor: number; fields: J[] };
const b = (hex: string): J => ({ bytes: hex });
const i = (n: number): J => ({ int: Math.round(n) });
const utf8hex = (s: string) => Buffer.from(s, 'utf8').toString('hex');

export interface Terms {
  buyer: string;
  seller: string;
  forwarder: string; // payment key hashes
  nodeKeys: string[]; // 3 ed25519 public keys, hex
  container: string;
  bands: { maxDegreeMinutes: number; sellerPct: number }[];
  deadline: number; // POSIX ms
  reclaimAfter: number; // POSIX ms
}

export function datumJson(t: Terms): J {
  return {
    constructor: 0,
    fields: [
      b(t.buyer),
      b(t.seller),
      b(t.forwarder),
      { list: t.nodeKeys.map(b) },
      b(utf8hex(t.container)),
      {
        list: t.bands.map((x) => ({
          constructor: 0,
          fields: [i(x.maxDegreeMinutes), i(x.sellerPct)],
        })),
      },
      i(t.deadline),
      i(t.reclaimAfter),
    ],
  };
}

export function summaryJson(s: VoyageSummary): J {
  return {
    constructor: 0,
    fields: [
      b(utf8hex(s.container)),
      b(s.readingsRoot),
      i(s.degreeMinutes),
      i(s.maxTempCenti),
      i(s.count),
    ],
  };
}

export const settleRedeemer = (
  s: VoyageSummary,
  sigs: { keyIndex: number; signature: string }[]
): J => ({
  constructor: 0,
  fields: [
    summaryJson(s),
    { list: sigs.map((x) => ({ constructor: 0, fields: [i(x.keyIndex), b(x.signature)] })) },
  ],
});
export const RECLAIM: J = { constructor: 1, fields: [] };
export const CANCEL: J = { constructor: 2, fields: [] };

export function sellerPct(bands: Terms['bands'], dm: number) {
  return bands.find((x) => dm <= x.maxDegreeMinutes)?.sellerPct ?? 0;
}

function builder() {
  const p = provider();
  return new MeshTxBuilder({ fetcher: p, submitter: p, evaluator: p });
}

function pickCollateral(utxos: UTxO[]) {
  const pure = utxos
    .filter(
      (u) =>
        u.output.amount.length === 1 &&
        u.output.amount[0].unit === 'lovelace' &&
        Number(u.output.amount[0].quantity) >= 5_000_000
    )
    .sort((a, b) => Number(a.output.amount[0].quantity) - Number(b.output.amount[0].quantity));
  if (!pure.length)
    throw new Error(
      'No ADA-only UTxO of 5 ADA or more for collateral. Send the wallet a little more test ADA.'
    );
  return pure[0];
}

/** Build (not sign) the lock: the buyer's payment goes to the script with the agreed terms as inline datum. */
export async function buildLock(address: string, terms: Terms, lovelace: number, utxos?: UTxO[]) {
  utxos ??= await provider().fetchAddressUTxOs(address);
  return builder()
    .txOut(SCRIPT_ADDRESS, [{ unit: 'lovelace', quantity: String(lovelace) }])
    .txOutInlineDatumValue(datumJson(terms), 'JSON')
    .metadataValue(1967, { app: 'beluga', action: 'lock', container: terms.container })
    .changeAddress(address)
    .selectUtxosFrom(utxos)
    .complete();
}

/** Buyer locks the payment with a server-held demo wallet. */
export async function lock(buyerWords: string[], terms: Terms, lovelace: number) {
  const { w, address } = await wallet(buyerWords);
  return exclusive(address, async () => {
    const unsigned = await buildLock(address, terms, lovelace, await w.getUtxos());
    const txHash = await w.submitTx(await w.signTx(unsigned));
    return { txHash, outputIndex: 0 };
  });
}

/**
 * A transaction signed in the party's own wallet (CIP-30 signTx returns only the witness set).
 * The server built the body, so it adds the witnesses and submits; the wallet never shares a key.
 */
export function withWitnesses(unsigned: string, witnessSet: string) {
  return addVKeyWitnessSetToTransaction(unsigned, witnessSet);
}
export async function submitWitnessed(unsigned: string, witnessSet: string) {
  return provider().submitTx(withWitnesses(unsigned, witnessSet));
}

/** Payment key hash of a wallet address; empty for script addresses. */
export const addressPkh = (address: string) => deserializeAddress(address).pubKeyHash;

async function findEscrowUtxo(txHash: string, outputIndex = 0) {
  const utxos = await provider().fetchUTxOs(txHash, outputIndex);
  const u = utxos.find((x) => x.output.address === SCRIPT_ADDRESS);
  if (!u)
    throw new Error('Escrow UTxO not found. It may not be confirmed yet, or it was already spent.');
  return u;
}

type SettleOpts = {
  signerRole: 'buyer' | 'seller';
  terms: Terms;
  escrow: { txHash: string; outputIndex: number };
  summary: VoyageSummary;
  sigs: { keyIndex: number; signature: string }[];
  buyerAddress: string;
  sellerAddress: string;
};

/** Build (not sign) the settlement. The signer is the buyer (any time) or the seller (after the deadline) and pays the fee. */
export async function buildSettle(opts: SettleOpts & { signerAddress: string; utxos?: UTxO[] }) {
  const utxos = opts.utxos ?? (await provider().fetchAddressUTxOs(opts.signerAddress));
  const pkh = addressPkh(opts.signerAddress);
  const esc = await findEscrowUtxo(opts.escrow.txHash, opts.escrow.outputIndex);
  const locked = Number(esc.output.amount.find((a) => a.unit === 'lovelace')!.quantity);
  const pct = sellerPct(opts.terms.bands, opts.summary.degreeMinutes);
  const sellerShare = Math.floor((locked * pct) / 100);
  const buyerShare = locked - sellerShare;
  const col = pickCollateral(utxos);

  const tx = builder()
    .spendingPlutusScriptV3()
    .txIn(esc.input.txHash, esc.input.outputIndex, esc.output.amount, esc.output.address)
    .txInInlineDatumPresent()
    .txInRedeemerValue(settleRedeemer(opts.summary, opts.sigs), 'JSON')
    .txInScript(SCRIPT_CBOR)
    .txInCollateral(col.input.txHash, col.input.outputIndex, col.output.amount, col.output.address)
    .requiredSignerHash(pkh);
  if (sellerShare > 0)
    tx.txOut(opts.sellerAddress, [{ unit: 'lovelace', quantity: String(sellerShare) }]);
  if (buyerShare > 0)
    tx.txOut(opts.buyerAddress, [{ unit: 'lovelace', quantity: String(buyerShare) }]);
  if (opts.signerRole === 'seller')
    tx.invalidBefore(Number(resolveSlotNo('preprod', opts.terms.deadline + 1000)) + 1);
  const unsigned = await tx
    .metadataValue(1967, {
      app: 'beluga',
      action: 'settle',
      container: opts.terms.container,
      readings_root: opts.summary.readingsRoot,
      seller_pct: pct,
    })
    .changeAddress(opts.signerAddress)
    .selectUtxosFrom(utxos)
    .complete();
  return { unsigned, sellerShare, buyerShare, pct };
}

/** Settle with a node-signed summary, signed by a server-held demo wallet. */
export async function settle(opts: SettleOpts & { signerWords: string[] }) {
  const { w, address } = await wallet(opts.signerWords);
  return exclusive(address, async () => {
    const { unsigned, ...rest } = await buildSettle({
      ...opts,
      signerAddress: address,
      utxos: await w.getUtxos(),
    });
    const txHash = await w.submitTx(await w.signTx(unsigned));
    return { txHash, ...rest };
  });
}

/** Buyer takes the funds back after reclaim_after. */
export async function reclaim(
  buyerWords: string[],
  terms: Terms,
  escrow: { txHash: string; outputIndex: number }
) {
  const { w, address, pkh } = await wallet(buyerWords);
  return exclusive(address, async () => {
    const utxos = await w.getUtxos();
    const esc = await findEscrowUtxo(escrow.txHash, escrow.outputIndex);
    const col = pickCollateral(utxos);
    const unsigned = await builder()
      .spendingPlutusScriptV3()
      .txIn(esc.input.txHash, esc.input.outputIndex, esc.output.amount, esc.output.address)
      .txInInlineDatumPresent()
      .txInRedeemerValue(RECLAIM, 'JSON')
      .txInScript(SCRIPT_CBOR)
      .txInCollateral(
        col.input.txHash,
        col.input.outputIndex,
        col.output.amount,
        col.output.address
      )
      .requiredSignerHash(pkh)
      .invalidBefore(Number(resolveSlotNo('preprod', terms.reclaimAfter + 1000)) + 1)
      .changeAddress(address)
      .selectUtxosFrom(utxos)
      .complete();
    return { txHash: await w.submitTx(await w.signTx(unsigned)) };
  });
}

/** Plain payment from one wallet to several addresses (used to give each demo party fee money). */
export async function send(words: string[], outs: { address: string; lovelace: number }[]) {
  const { w, address } = await wallet(words);
  return exclusive(address, async () => {
    const tx = builder();
    for (const o of outs) tx.txOut(o.address, [{ unit: 'lovelace', quantity: String(o.lovelace) }]);
    const unsigned = await tx
      .changeAddress(address)
      .selectUtxosFrom(await w.getUtxos())
      .complete();
    return { txHash: await w.submitTx(await w.signTx(unsigned)) };
  });
}

/** Anchor a handover report hash on Cardano as transaction metadata (label 1967). */
export async function anchor(words: string[], payload: Record<string, string | number>) {
  const { w, address } = await wallet(words);
  return exclusive(address, async () => {
    const unsigned = await builder()
      .txOut(address, [{ unit: 'lovelace', quantity: '1500000' }])
      .metadataValue(1967, { app: 'beluga', ...payload })
      .changeAddress(address)
      .selectUtxosFrom(await w.getUtxos())
      .complete();
    return { txHash: await w.submitTx(await w.signTx(unsigned)) };
  });
}
