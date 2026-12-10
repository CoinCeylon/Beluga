// Runs the compiled Compact circuit locally (no proof server, no network) to
// check the contract logic: a cold batch is accepted, a warm one is refused,
// and a batch cannot be proven twice.
import {
  createCircuitContext,
  createConstructorContext,
  sampleContractAddress,
} from '@midnight-ntwrk/compact-runtime';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { Contract, ledger } from './managed/beluga/contract/index.js';
import { encodeTemp, witnesses, type BelugaPrivateState } from './witnesses.ts';

const COIN_PK = '00'.repeat(32);
const LIMIT = encodeTemp(-18);
const container = new Uint8Array(32).fill(7);

async function setup(temps: number[]) {
  const ps: BelugaPrivateState = { readings: temps.map(encodeTemp), salt: randomBytes(32) };
  const c = new Contract<BelugaPrivateState>(witnesses as never);
  const init = await c.initialState(createConstructorContext(ps, COIN_PK));
  const address = sampleContractAddress();
  const ctx = createCircuitContext({
    circuitId: 'proveCompliant',
    contractAddress: address,
    coinPublicKeyOrZswapState: COIN_PK,
    contractState: init.currentContractState,
    privateState: init.currentPrivateState,
  });
  return { c, ctx, address };
}

const cold = [-22.1, -21.8, -22.4, -21.9, -22.0, -21.7, -22.2, -22.3, -21.6, -22.0, -21.9, -22.1];

test('a cold batch is proven and only its commitment is stored', async () => {
  const { c, ctx, address } = await setup(cold);
  const r = await c.circuits.proveCompliant(ctx, container, LIMIT);
  const l = ledger(r.context.queryContexts[address].state);
  assert.equal(l.proofs, 1n);
  assert.equal(l.compliantBatches.size(), 1n);
  const [[commitment, who]] = [...l.compliantBatches];
  assert.equal(commitment.length, 32);
  assert.deepEqual(who, container);
});

test('a batch with one reading above the limit is refused', async () => {
  const warm = [...cold];
  warm[7] = -12.5;
  const { c, ctx } = await setup(warm);
  await assert.rejects(c.circuits.proveCompliant(ctx, container, LIMIT), /above the limit/);
});

test('the same batch cannot be proven twice', async () => {
  const { c, ctx } = await setup(cold);
  const r = await c.circuits.proveCompliant(ctx, container, LIMIT);
  await assert.rejects(c.circuits.proveCompliant(r.context, container, LIMIT), /already proven/);
});
