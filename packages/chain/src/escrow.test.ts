import { MeshWallet, type UTxO } from '@meshsdk/core';
import { Transaction } from '@meshsdk/core-cst';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCRIPT_ADDRESS, addressPkh, buildLock, withWitnesses, type Terms } from './escrow.ts';

// An offline wallet stands in for a CIP-30 browser wallet: signTx(tx, partial, returnFullTx=false)
// returns only the witness set, which is what Lace or Eternl hand back.
async function offlineWallet() {
  const w = new MeshWallet({
    networkId: 0,
    key: { type: 'mnemonic', words: MeshWallet.brew() as string[] },
  });
  await w.init();
  return { w, address: await w.getChangeAddress() };
}

const fakeUtxo = (address: string): UTxO => ({
  input: { txHash: 'a'.repeat(64), outputIndex: 0 },
  output: { address, amount: [{ unit: 'lovelace', quantity: '100000000' }] },
});

test("a lock built for a browser wallet gets that wallet's signature added", async () => {
  const buyer = await offlineWallet();
  const terms: Terms = {
    buyer: addressPkh(buyer.address),
    seller: '11'.repeat(28),
    forwarder: '22'.repeat(28),
    nodeKeys: ['33'.repeat(32), '44'.repeat(32), '55'.repeat(32)],
    container: 'MSKU1234567',
    bands: [{ maxDegreeMinutes: 30, sellerPct: 100 }],
    deadline: Date.now() + 1e9,
    reclaimAfter: Date.now() + 2e9,
  };
  const unsigned = await buildLock(buyer.address, terms, 40_000_000, [fakeUtxo(buyer.address)]);
  const witnessSet = await buyer.w.signTx(unsigned, true, false);
  const signed = Transaction.fromCbor(withWitnesses(unsigned, witnessSet) as never);
  assert.equal(signed.witnessSet().vkeys()?.size(), 1);
  assert.equal(signed.body().outputs()[0].address().toBech32(), SCRIPT_ADDRESS);
  assert.equal(
    signed.getId(),
    Transaction.fromCbor(unsigned as never).getId(),
    'adding witnesses must not change the body'
  );
});

test('addressPkh reads the payment key hash', async () => {
  const { address } = await offlineWallet();
  assert.match(addressPkh(address), /^[0-9a-f]{56}$/);
});

test("a wallet link only passes with that wallet's own signature", async () => {
  const { linkNonce, verifyWalletLink } = await import('./walletlink.ts');
  const { Address } = await import('@meshsdk/core-cst');
  const a = await offlineWallet();
  const b = await offlineWallet();
  const nonce = linkNonce('acc1');
  const sig = await a.w.signData(nonce, a.address, false);
  const hex = Address.fromBech32(a.address).toBytes();
  assert.equal((await verifyWalletLink(nonce, hex, sig)).address, a.address);
  await assert.rejects(verifyWalletLink(nonce, b.address, sig), /did not match/);
  await assert.rejects(verifyWalletLink(linkNonce('acc1'), a.address, sig), /did not match/);
});
