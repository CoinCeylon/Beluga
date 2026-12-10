// Proves a whole voyage on Midnight: every batch of 12 trusted readings stayed at or below the limit.
//
//   pnpm prove <beluga-evidence-MSKU1234567.json>              prove on Midnight Preview (laptop: proof server + DUST needed)
//   pnpm prove <evidence.json> --dry                           run the circuit locally only, no network
//   pnpm prove <evidence.json> --post http://localhost:3000    also send the result to the Beluga app
//   pnpm prove <evidence.json> --max 6                         prove at most 6 new batches this run (each takes a minute or two)
//
// Re-running resumes: batches already proven in data/proofs-<container>.json are kept, not proven again.
//
// It joins the contract already deployed (MIDNIGHT_CONTRACT, else data/deployment.json, else the one in DEPLOY.md).
// A batch with a reading above the limit cannot be proven: the circuit refuses it, which is the point.
// The result goes to data/proofs-<container>.json.
import { proofBatches, type EvidencePack, type MidnightProofRun } from '@beluga/core';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { encodeTempUp, type BelugaPrivateState } from '../witnesses.ts';
import { NETWORK_ID } from './config.ts';

const DATA = join(import.meta.dirname, '../../data');
const LIVE_CONTRACT = 'f2021366b82629cff2c327aaa6fa382b314312ac3a744fcb693565252849d7f1';
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !/^https?:/.test(a));
if (!file) {
  console.error('usage: pnpm prove <evidence.json> [--dry] [--post <app url>]');
  process.exit(2);
}
const dry = args.includes('--dry');
const postUrl = args.includes('--post') ? args[args.indexOf('--post') + 1] : undefined;
const maxNew = args.includes('--max') ? Number(args[args.indexOf('--max') + 1]) : Infinity;

const pack = JSON.parse(
  readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), file), 'utf8')
) as EvidencePack;
if (pack.format !== 'beluga-evidence/1')
  throw new Error(`not a Beluga evidence pack: ${pack.format}`);
const limitC = Number((pack.agreement?.terms as { limitC?: number } | undefined)?.limitC ?? -18);
const { batches, skipped } = proofBatches(pack.readings, limitC);
const containerHash = new Uint8Array(createHash('sha256').update(pack.container).digest());
const limitEnc = encodeTempUp(limitC);
log(
  `${pack.container}: ${batches.length} batches of 12 trusted readings, ${batches.filter((b) => b.provable).length} at or below ${limitC} °C${skipped ? `, ${skipped} points without a 2-of-3 quorum left out` : ''}`
);

const contractAddress =
  process.env.MIDNIGHT_CONTRACT ??
  (existsSync(join(DATA, 'deployment.json'))
    ? JSON.parse(readFileSync(join(DATA, 'deployment.json'), 'utf8')).contractAddress
    : LIVE_CONTRACT);

// A fresh random salt per batch: the commitment on chain reveals nothing about the readings.
const stateFor = (values: number[]): BelugaPrivateState => ({
  readings: values.map(encodeTempUp),
  salt: randomBytes(32),
});

type Prover = (ps: BelugaPrivateState) => Promise<string>;
let prover: Prover;
let stop = async () => {};

if (dry) {
  const { createConstructorContext, createCircuitContext, sampleContractAddress } =
    await import('@midnight-ntwrk/compact-runtime');
  const { Contract } = await import('../managed/beluga/contract/index.js');
  const { witnesses } = await import('../witnesses.ts');
  prover = async (ps) => {
    const c = new Contract<BelugaPrivateState>(witnesses as never);
    const init = await c.initialState(createConstructorContext(ps, '00'.repeat(32)));
    const ctx = createCircuitContext({
      circuitId: 'proveCompliant',
      contractAddress: sampleContractAddress(),
      coinPublicKeyOrZswapState: '00'.repeat(32),
      contractState: init.currentContractState,
      privateState: init.currentPrivateState,
    });
    await c.circuits.proveCompliant(ctx, containerHash, limitEnc);
    return 'dry-run';
  };
} else {
  const { findDeployedContract } = await import('@midnight-ntwrk/midnight-js-contracts');
  const { connect } = await import('./providers.ts');
  const { wallet, providers, compiledContract } = await connect();
  stop = () => wallet.stop();
  log('joining contract', contractAddress);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const found: any = await findDeployedContract(
    providers as any,
    {
      compiledContract,
      contractAddress,
      privateStateId: 'beluga',
      initialPrivateState: stateFor(batches[0]?.values ?? []),
    } as any
  );
  const states = providers.privateStateProvider.forContract(contractAddress);
  prover = async (ps) => {
    await states.set('beluga', ps);
    const call = await found.callTx.proveCompliant(containerHash, limitEnc);
    return String(call.public.txId);
  };
}

const out: MidnightProofRun = {
  format: 'beluga-midnight-proofs/1',
  network: dry ? 'local (dry run)' : NETWORK_ID,
  contractAddress: dry ? 'local' : contractAddress,
  container: pack.container,
  limitC,
  at: new Date().toISOString(),
  skipped,
  batches: [],
};

mkdirSync(DATA, { recursive: true });
const outFile = join(DATA, `proofs-${pack.container}${dry ? '.dry' : ''}.json`);
const earlier: MidnightProofRun | null = existsSync(outFile)
  ? JSON.parse(readFileSync(outFile, 'utf8'))
  : null;
const done = new Map(
  (earlier?.contractAddress === out.contractAddress ? earlier.batches : [])
    .filter((b) => b.txId)
    .map((b) => [`${b.fromSeq}-${b.toSeq}`, b.txId!])
);
let fresh = 0;
// Saved after every proof, so an interrupted run loses nothing.
const save = () => writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n');

for (const b of batches) {
  const { values, ...meta } = b;
  const already = done.get(`${b.fromSeq}-${b.toSeq}`);
  if (already) {
    out.batches.push({ ...meta, txId: already });
    continue;
  }
  const label = `batch ${b.index + 1}/${batches.length} (readings ${b.fromSeq}–${b.toSeq}, max ${b.maxC} °C)`;
  if (!b.provable) {
    log(`${label}: above the limit, cannot be proven`);
    out.batches.push({ ...meta, txId: null, error: 'A reading in this batch is above the limit' });
    continue;
  }
  if (fresh >= maxNew) {
    out.batches.push({ ...meta, txId: null, error: 'Not proven yet' });
    continue;
  }
  fresh++;
  try {
    log(`${label}: proving…`);
    const txId = await prover(stateFor(values));
    log(`${label}: ${txId}`);
    out.batches.push({ ...meta, txId });
    save();
  } catch (e) {
    const error = String((e as Error).message ?? e).slice(0, 200);
    log(`${label}: failed: ${error}`);
    out.batches.push({ ...meta, txId: null, error });
  }
}

save();
const proven = out.batches.filter((b) => b.txId).length;
log(`${proven} of ${batches.length} batches proven; saved to ${outFile}`);

if (postUrl) {
  const res = await fetch(`${postUrl.replace(/\/$/, '')}/api/midnight`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(process.env.BELUGA_OPERATOR_TOKEN
        ? { 'x-beluga-token': process.env.BELUGA_OPERATOR_TOKEN }
        : {}),
    },
    body: JSON.stringify(out),
  });
  log(`sent to the app: ${res.status} ${res.ok ? '' : await res.text()}`);
}
await stop();
process.exit(0);
