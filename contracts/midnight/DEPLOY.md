# Deploying the Beluga contract to Midnight Preview

The Midnight wallet syncs over WebSockets and the proof server runs in Docker, so deploy from a
machine with Docker Desktop (Windows, macOS or Linux).

## Once

1. Install **Docker Desktop** and start it.
2. Copy `MIDNIGHT_SEED=...` from `demo-wallets.env` into the repo-root `.env` (testnet only, never
   commit).
3. `pnpm install`

## Steps (PowerShell, in `contracts/midnight`)

```powershell
docker run -d --name proof-server -p 6300:6300 midnightntwrk/proof-server:9.0.2   # keep running
$env:MIDNIGHT_SEED = (Select-String -Path ..\..\.env -Pattern '^MIDNIGHT_SEED=').Line.Split('=')[1]
pnpm address     # prints mn_addr_preview1...; request tNIGHT at the faucet if the balance is 0
pnpm dust        # waits for tNIGHT, registers it for DUST, waits for DUST (first sync can be slow)
pnpm run deploy  # deploys the contract and submits one proveCompliant proof (see src/deploy/deploy.ts); `pnpm deploy` alone is a pnpm built-in, so use `pnpm run deploy`
```

Versions: proof server 9.0.2 (ledger 9), `@midnightntwrk/wallet-sdk` 2.0.1,
`@midnight-ntwrk/midnight-js-*` 5.0.1, Compact 0.36.1 (language 0.28) / compact-runtime 0.21.0.
midnight-js 5.0.1 refuses contracts from Compact 0.37 (runtime 0.22), so stay on 0.36.1 until a
midnight-js release supports it.

## Prove a whole voyage

After a voyage, download its evidence pack from the app (Shipment page, "Download evidence pack")
and run, with the proof server up:

```powershell
pnpm prove ..\..\beluga-evidence-MSKU1234567.json --dry                               # circuit only, no network: checks which batches can be proven
pnpm prove ..\..\beluga-evidence-MSKU1234567.json --max 6 --post http://localhost:3000  # prove 6 batches on Preview and show them in the app
```

It splits the trusted (2-of-3) readings into batches of 12, the size the circuit takes, and submits
one `proveCompliant` per batch with a fresh salt, so only a commitment goes on chain. A batch with a
reading above the limit is refused by the circuit and shows red in the app. Each proof takes a
minute or two, so a 21-day voyage (about 50 batches at 30-minute readings) is best done a few
batches at a time: re-running resumes from `data/proofs-<container>.json` and skips batches already
proven. The app checks every claimed batch against its own signed readings before it shows it, so a
proof run made from an edited log is refused.

The proving keys are not in git. To regenerate them on Windows without WSL, download
`compactc_v0.36.1_x86_64-unknown-linux-musl.zip` from the midnightntwrk/compact GitHub releases,
unzip it to `C:\compactc` and run this in `contracts/midnight`:

```powershell
docker run --rm -v C:\compactc:/opt/compact:ro -v ${PWD}:/work -w /work debian:bookworm-slim bash -c "apt-get update -qq && apt-get install -y -qq ca-certificates && cp -r /opt/compact /tmp/c && chmod +x /tmp/c/* && /tmp/c/compactc src/beluga.compact /tmp/out && cp -r /tmp/out/. src/managed/beluga/"
```

Or copy `src/managed/beluga/keys/` from a machine that has them.

## Deployed on Preview (8 Dec 2026)

- Contract address: `f2021366b82629cff2c327aaa6fa382b314312ac3a744fcb693565252849d7f1`
- Deploy tx: `0072777cd0cf81776c38251858c453a1be69278905cd27efe4bd504f524236ae03`
- `proveCompliant` tx (container MSKU7654321, 12 readings at or below -18 °C):
  `000dfe9b91a636dcc8fd9834976939f0c2fb471c035c462e7cd604332deead640a`
