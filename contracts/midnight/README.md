# Beluga on Midnight: private compliance proof

`src/beluga.compact` proves that every reading in a batch is at or below the agreed limit, and publishes only a commitment to the batch. Buyers and insurers learn "compliant" without seeing the temperature log.

## Status

Compiles with Compact toolchain 0.37.0 (language 0.29). `pnpm test` runs the circuit locally with `@midnight-ntwrk/compact-runtime` 0.22.0: a cold batch is accepted and only its commitment is stored, a batch with one warm reading is refused, and a batch cannot be proven twice.

**Not yet deployed** to a Midnight network, so the app still labels the privacy proof as planned. Cardano holds the signed summary and handover hashes.

Known limit: the circuit does not yet check the nodes' signatures over the batch, so the prover is trusted to feed the real readings. Checking ed25519 signatures inside the circuit is the next step.

## Compile (Windows: inside WSL 2 Ubuntu)

```bash
curl --proto '=https' --tlsv1.2 -LsSf https://github.com/midnightntwrk/compact/releases/latest/download/compact-installer.sh | sh
compact update 0.37.0
cd contracts/midnight
compact compile src/beluga.compact src/managed/beluga
pnpm test
```

Proving keys are downloaded from `srs.midnight.network` during a full compile. `compact compile --skip-zk ...` builds the TypeScript output only, which is enough for `pnpm test`.

## Run a proof locally

Proof server (Docker Desktop with the WSL 2 backend):

```bash
docker run -p 6300:6300 midnightntwrk/proof-server:9.0.2
```

Network: Midnight **Preview** needs no API key (Preprod on Midnight now needs a Blockfrost project ID). Toolchain 0.37.0 pairs with Midnight.js 6.
