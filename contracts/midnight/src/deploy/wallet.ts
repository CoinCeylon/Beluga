import {
  DustWallet,
  InMemoryTransactionHistoryStorage,
  PublicKey,
  ShieldedWallet,
  UnshieldedWallet,
  WalletEntrySchema,
  WalletFacade,
  WalletSeeds,
  createKeystore,
  generateRandomSeed,
  mergeWalletEntries,
} from '@midnightntwrk/wallet-sdk';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { CONFIG, NETWORK_ID } from './config.ts';

(globalThis as unknown as { WebSocket: unknown }).WebSocket = WebSocket;

// Testnet-only seed, kept out of git (data/ is ignored). MIDNIGHT_SEED overrides it.
const DATA = join(import.meta.dirname, '../../data');
const seedFile = join(DATA, 'midnight-seed.hex');

export function loadSeed(): string {
  if (process.env.MIDNIGHT_SEED) return process.env.MIDNIGHT_SEED;
  if (existsSync(seedFile)) return readFileSync(seedFile, 'utf8').trim();
  mkdirSync(DATA, { recursive: true });
  const seed = Buffer.from(generateRandomSeed()).toString('hex');
  writeFileSync(seedFile, seed + '\n', { mode: 0o600 });
  return seed;
}

export function keys(seed = loadSeed()) {
  const seeds = WalletSeeds.fromMasterSeed(Buffer.from(seed, 'hex'));
  const unshieldedKeystore = createKeystore(
    { kind: 'schnorr', secret: seeds.unshielded },
    NETWORK_ID
  );
  return { seeds, unshieldedKeystore };
}

export async function openWallet(seed = loadSeed()) {
  const { seeds, unshieldedKeystore } = keys(seed);
  const configuration = {
    networkId: NETWORK_ID,
    indexerClientConnection: { indexerHttpUrl: CONFIG.indexer, indexerWsUrl: CONFIG.indexerWS },
    provingServerUrl: new URL(CONFIG.proofServer),
    relayURL: new URL(CONFIG.node.replace(/^http/, 'ws')),
    txHistoryStorage: new InMemoryTransactionHistoryStorage(WalletEntrySchema, mergeWalletEntries),
    costParameters: { additionalFeeOverhead: 300_000_000_000_000n, feeBlocksMargin: 5 },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wallet = await WalletFacade.init({
    configuration,
    shielded: (config: any) => ShieldedWallet(config).startWithSeed(seeds.shielded),
    unshielded: (config: any) =>
      UnshieldedWallet(config).startWithPublicKey(PublicKey.fromKeyStore(unshieldedKeystore)),
    dust: (config: any) => DustWallet(config).startWithSeed(seeds.dust),
  } as any);
  await wallet.start(seeds as any);
  return { wallet, unshieldedKeystore, seeds };
}
