// Deploys the Beluga contract to Midnight Preview and submits one proveCompliant proof.
// Needs the proof server on port 6300, the proving keys in src/managed/beluga/keys and DUST in the wallet (run `pnpm dust` first).
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deployContract } from "@midnight-ntwrk/midnight-js-contracts";
import { httpClientProofProvider } from "@midnight-ntwrk/midnight-js-http-client-proof-provider";
import { indexerPublicDataProvider } from "@midnight-ntwrk/midnight-js-indexer-public-data-provider";
import { levelPrivateStateProvider } from "@midnight-ntwrk/midnight-js-level-private-state-provider";
import { NodeZkConfigProvider } from "@midnight-ntwrk/midnight-js-node-zk-config-provider";
import { ZswapSecretKeys } from "@midnight-ntwrk/midnight-js-protocol/v9";
import { CompiledContract } from "@midnight-ntwrk/midnight-js-protocol/v9/compact-js";
import { createLedger9MidnightProvider, createLedger9WalletProvider } from "@midnight-ntwrk/midnight-js-types";
import { WebSocket } from "ws";
import { Contract } from "../managed/beluga/contract/index.js";
import { encodeTemp, witnesses, type BelugaPrivateState } from "../witnesses.ts";
import { CONFIG, NETWORK_ID } from "./config.ts";
import { openWallet } from "./wallet.ts";

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const DATA = join(import.meta.dirname, "../../data");
const ZK_PATH = join(import.meta.dirname, "../managed/beluga");

// The level store keeps the private state and the contract's maintenance key, encrypted with this password.
function storagePassword(): string {
  if (process.env.MIDNIGHT_STORAGE_PASSWORD) return process.env.MIDNIGHT_STORAGE_PASSWORD;
  const file = join(DATA, "storage-password.txt");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  mkdirSync(DATA, { recursive: true });
  const pw = randomBytes(24).toString("base64url");
  writeFileSync(file, pw + "\n", { mode: 0o600 });
  return pw;
}

const { wallet, seeds, unshieldedKeystore } = await openWallet();
log("wallet started:", String(unshieldedKeystore.getBech32Address()));
await wallet.waitForSyncedState();
log("wallet synced");

const zswap = ZswapSecretKeys.fromSeed(seeds.shielded);
const ttl = () => new Date(Date.now() + 60 * 60 * 1000);

// The wallet facade balances (pays fees in DUST) and submits; midnight-js hands it transactions as bytes.
const walletProvider = createLedger9WalletProvider({
  getCoinPublicKey: () => zswap.coinPublicKey,
  getEncryptionPublicKey: () => zswap.encryptionPublicKey,
  balanceTx: async (tx, t) => {
    const recipe = await wallet.balanceUnboundTransaction(wallet.adoptTransaction(tx.serialize(), "Unbound"), { ttl: t ?? ttl() });
    return (await wallet.finalizeRecipe(recipe)).serialize();
  },
});
const midnightProvider = createLedger9MidnightProvider((tx) => wallet.submitTransaction(wallet.adoptTransaction(tx.serialize(), "Finalized")));

const zkConfigProvider = new NodeZkConfigProvider(ZK_PATH);
const providers = {
  privateStateProvider: levelPrivateStateProvider({
    midnightDbName: join(DATA, "midnight-level-db"),
    privateStateStoreName: "beluga-private-state",
    privateStoragePasswordProvider: storagePassword,
    accountId: String(unshieldedKeystore.getBech32Address()),
  }),
  publicDataProvider: indexerPublicDataProvider({ queryURL: CONFIG.indexer, subscriptionURL: CONFIG.indexerWS, webSocket: WebSocket }),
  zkConfigProvider,
  proofProvider: httpClientProofProvider({ url: CONFIG.proofServer, zkConfigProvider }),
  walletProvider,
  midnightProvider,
  config: { networkId: NETWORK_ID, ttlSeconds: 3600 },
};

const compiledContract = CompiledContract.make("Beluga", Contract).pipe(
  CompiledContract.withWitnesses(witnesses as never),
  CompiledContract.withCompiledFileAssets(ZK_PATH),
);

// One hourly batch of a cold reefer: 12 readings, all at or below the -18 °C limit. Only a commitment goes on chain.
const cold = [-22.1, -21.8, -22.4, -21.9, -22.0, -21.7, -22.2, -22.3, -21.6, -22.0, -21.9, -22.1];
const initialPrivateState: BelugaPrivateState = { readings: cold.map(encodeTemp), salt: randomBytes(32) };
const container = process.env.CONTAINER ?? "MSKU7654321";
const containerHash = new Uint8Array(createHash("sha256").update(container).digest());

log("deploying (proving takes a few minutes)…");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const deployed: any = await deployContract(providers as any, {
  compiledContract,
  privateStateId: "beluga",
  initialPrivateState,
} as any);
const contractAddress = String(deployed.deployTxData.public.contractAddress);
const deployTxId = String(deployed.deployTxData.public.txId);
log("contract address:", contractAddress);
log("deploy tx:", deployTxId);

log(`proving batch for ${container} is at or below -18 °C…`);
const call = await deployed.callTx.proveCompliant(containerHash, encodeTemp(-18));
const callTxId = String(call.public.txId);
log("proveCompliant tx:", callTxId);

mkdirSync(DATA, { recursive: true });
writeFileSync(join(DATA, "deployment.json"), JSON.stringify({ network: NETWORK_ID, contractAddress, deployTxId, proveCompliantTxId: callTxId, container, at: new Date().toISOString() }, null, 2) + "\n");
log("saved to contracts/midnight/data/deployment.json");
await wallet.stop();
process.exit(0);
