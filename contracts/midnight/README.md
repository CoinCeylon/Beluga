# Beluga on Midnight: private compliance proof

`src/beluga.compact` proves that every reading in a batch is at or below the agreed limit, and publishes only a commitment to the batch. Buyers and insurers learn "compliant" without seeing the temperature log.

## Status

Written, **not yet compiled or deployed**. Until it is, the app marks the privacy proof as planned, and Cardano still holds the signed summary and handover hashes.

Known limit: the circuit does not yet check the nodes' signatures over the batch, so the prover is trusted to feed the real readings. Checking ed25519 signatures inside the circuit is the next step.

## Compile (Windows: inside WSL 2 Ubuntu)

```bash
curl --proto '=https' --tlsv1.2 -LsSf https://github.com/midnightntwrk/compact/releases/latest/download/compact-installer.sh | sh
compact update 0.37.0
cd contracts/midnight
compact compile src/beluga.compact src/managed/beluga
```

## Run a proof locally

Proof server (Docker Desktop with the WSL 2 backend):

```bash
docker run -p 6300:6300 midnightntwrk/proof-server:9.0.2
```

Network: Midnight **Preview** needs no API key (Preprod on Midnight now needs a Blockfrost project ID). Toolchain 0.37.0 pairs with Midnight.js 6.
