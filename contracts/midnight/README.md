# Beluga on Midnight: private compliance proof

`src/beluga.compact` proves that every reading in a batch is at or below the agreed limit, and
publishes only a commitment to the batch. Buyers and insurers learn "compliant" without seeing the
temperature log.

## Status

Compiles with Compact toolchain 0.36.1 (midnight-js 5.0.1 does not yet accept 0.37 output).
`pnpm test` runs the circuit locally with `@midnight-ntwrk/compact-runtime` 0.21.0: a cold batch is
accepted and only its commitment is stored, a batch with one warm reading is refused, and a batch
cannot be proven twice.

**Deployed on Midnight Preview** (8 Dec 2026), and one `proveCompliant` proof submitted (container
MSKU7654321, 12 readings at or below −18 °C):

- Contract address: `f2021366b82629cff2c327aaa6fa382b314312ac3a744fcb693565252849d7f1`
- Deploy tx: `0072777cd0cf81776c38251858c453a1be69278905cd27efe4bd504f524236ae03`
- Proof tx: `000dfe9b91a636dcc8fd9834976939f0c2fb471c035c462e7cd604332deead640a`

Deploy steps (Windows laptop; the cloud build box can't open the WebSockets the wallet needs):
[DEPLOY.md](DEPLOY.md).

Known limit: the circuit does not yet check the nodes' signatures over the batch, so the prover is
trusted to feed the real readings. Checking ed25519 signatures inside the circuit is the next step.

## Compile (Windows: inside WSL 2 Ubuntu)

```bash
curl --proto '=https' --tlsv1.2 -LsSf https://github.com/midnightntwrk/compact/releases/latest/download/compact-installer.sh | sh
compact update 0.36.1
cd contracts/midnight
compact compile src/beluga.compact src/managed/beluga
pnpm test
```

Proving keys are downloaded from `srs.midnight.network` during a full compile.
`compact compile --skip-zk ...` builds the TypeScript output only, which is enough for `pnpm test`.

## Run a proof locally

Proof server (Docker Desktop with the WSL 2 backend):

```bash
docker run -p 6300:6300 midnightntwrk/proof-server:9.0.2
```

Network: Midnight **Preview** needs no API key (Preprod on Midnight now needs a Blockfrost project
ID). Toolchain 0.36.1 pairs with Midnight.js 5.0.1.
