// Deploys the Beluga contract to Midnight Preview and submits one proveCompliant proof.
// Needs the proof server on port 6300, the proving keys in src/managed/beluga/keys and DUST in the wallet (run `pnpm dust` first).
import { deployContract } from '@midnight-ntwrk/midnight-js-contracts';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeTemp, type BelugaPrivateState } from '../witnesses.ts';
import { NETWORK_ID } from './config.ts';
import { connect, DATA, log } from './providers.ts';

const { wallet, providers, compiledContract } = await connect();

// One hourly batch of a cold reefer: 12 readings, all at or below the -18 °C limit. Only a commitment goes on chain.
const cold = [-22.1, -21.8, -22.4, -21.9, -22.0, -21.7, -22.2, -22.3, -21.6, -22.0, -21.9, -22.1];
const initialPrivateState: BelugaPrivateState = {
  readings: cold.map(encodeTemp),
  salt: randomBytes(32),
};
const container = process.env.CONTAINER ?? 'MSKU7654321';
const containerHash = new Uint8Array(createHash('sha256').update(container).digest());

log('deploying (proving takes a few minutes)…');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const deployed: any = await deployContract(
  providers as any,
  {
    compiledContract,
    privateStateId: 'beluga',
    initialPrivateState,
  } as any
);
const contractAddress = String(deployed.deployTxData.public.contractAddress);
const deployTxId = String(deployed.deployTxData.public.txId);
log('contract address:', contractAddress);
log('deploy tx:', deployTxId);

log(`proving batch for ${container} is at or below -18 °C…`);
const call = await deployed.callTx.proveCompliant(containerHash, encodeTemp(-18));
const callTxId = String(call.public.txId);
log('proveCompliant tx:', callTxId);

mkdirSync(DATA, { recursive: true });
writeFileSync(
  join(DATA, 'deployment.json'),
  JSON.stringify(
    {
      network: NETWORK_ID,
      contractAddress,
      deployTxId,
      proveCompliantTxId: callTxId,
      container,
      at: new Date().toISOString(),
    },
    null,
    2
  ) + '\n'
);
log('saved to contracts/midnight/data/deployment.json');
await wallet.stop();
process.exit(0);
