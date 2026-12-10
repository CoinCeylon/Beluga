// Wallet, providers and compiled contract shared by deploy.ts and prove.ts.
// Needs the proof server on port 6300 and the proving keys in src/managed/beluga/keys.
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { levelPrivateStateProvider } from '@midnight-ntwrk/midnight-js-level-private-state-provider';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { ZswapSecretKeys } from '@midnight-ntwrk/midnight-js-protocol/v9';
import { CompiledContract } from '@midnight-ntwrk/midnight-js-protocol/v9/compact-js';
import {
  createLedger9MidnightProvider,
  createLedger9WalletProvider,
} from '@midnight-ntwrk/midnight-js-types';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { Contract } from '../managed/beluga/contract/index.js';
import { witnesses } from '../witnesses.ts';
import { CONFIG, NETWORK_ID } from './config.ts';
import { openWallet } from './wallet.ts';

export const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
export const DATA = join(import.meta.dirname, '../../data');
const ZK_PATH = join(import.meta.dirname, '../managed/beluga');

// The level store keeps the private state and the contract's maintenance key, encrypted with this password.
function storagePassword(): string {
  if (process.env.MIDNIGHT_STORAGE_PASSWORD) return process.env.MIDNIGHT_STORAGE_PASSWORD;
  const file = join(DATA, 'storage-password.txt');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync(DATA, { recursive: true });
  const pw = randomBytes(24).toString('base64url');
  writeFileSync(file, pw + '\n', { mode: 0o600 });
  return pw;
}

export async function connect() {
  const { wallet, seeds, unshieldedKeystore } = await openWallet();
  log('wallet started:', String(unshieldedKeystore.getBech32Address()));
  await wallet.waitForSyncedState();
  log('wallet synced');

  const zswap = ZswapSecretKeys.fromSeed(seeds.shielded);
  const ttl = () => new Date(Date.now() + 60 * 60 * 1000);

  // The wallet facade balances (pays fees in DUST) and submits; midnight-js hands it transactions as bytes.
  const walletProvider = createLedger9WalletProvider({
    getCoinPublicKey: () => zswap.coinPublicKey,
    getEncryptionPublicKey: () => zswap.encryptionPublicKey,
    balanceTx: async (tx, t) => {
      const recipe = await wallet.balanceUnboundTransaction(
        wallet.adoptTransaction(tx.serialize(), 'Unbound'),
        { ttl: t ?? ttl() }
      );
      return (await wallet.finalizeRecipe(recipe)).serialize();
    },
  });
  const midnightProvider = createLedger9MidnightProvider((tx) =>
    wallet.submitTransaction(wallet.adoptTransaction(tx.serialize(), 'Finalized'))
  );

  const zkConfigProvider = new NodeZkConfigProvider(ZK_PATH);
  const providers = {
    privateStateProvider: levelPrivateStateProvider({
      midnightDbName: join(DATA, 'midnight-level-db'),
      privateStateStoreName: 'beluga-private-state',
      privateStoragePasswordProvider: storagePassword,
      accountId: String(unshieldedKeystore.getBech32Address()),
    }),
    publicDataProvider: indexerPublicDataProvider({
      queryURL: CONFIG.indexer,
      subscriptionURL: CONFIG.indexerWS,
      webSocket: WebSocket,
    }),
    zkConfigProvider,
    proofProvider: httpClientProofProvider({ url: CONFIG.proofServer, zkConfigProvider }),
    walletProvider,
    midnightProvider,
    config: { networkId: NETWORK_ID, ttlSeconds: 3600 },
  };

  const compiledContract = CompiledContract.make('Beluga', Contract).pipe(
    CompiledContract.withWitnesses(witnesses as never),
    CompiledContract.withCompiledFileAssets(ZK_PATH)
  );

  return { wallet, providers, compiledContract };
}
