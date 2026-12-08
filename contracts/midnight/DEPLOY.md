# Deploying the Beluga contract to Midnight Preview (Windows laptop)

The cloud build box can't open WebSockets, which the Midnight wallet needs, so the deploy runs on a laptop.

## Once
1. Install **Docker Desktop** and start it.
2. Copy `MIDNIGHT_SEED=...` from `demo-wallets.env` into the repo-root `.env` (testnet only, never commit).
3. `pnpm install`

## Steps (PowerShell, in `contracts/midnight`)
```powershell
docker run -d --name proof-server -p 6300:6300 midnightntwrk/proof-server:9.0.2   # keep running
$env:MIDNIGHT_SEED = (Select-String -Path ..\..\.env -Pattern '^MIDNIGHT_SEED=').Line.Split('=')[1]
pnpm address     # prints mn_addr_preview1...; request tNIGHT at the faucet if the balance is 0
pnpm dust        # waits for tNIGHT, registers it for DUST, waits for DUST (first sync can be slow)
pnpm deploy      # deploys the contract and submits one proveCompliant proof (see src/deploy/deploy.ts)
```

Versions: proof server 9.0.2 (ledger 9), `@midnightntwrk/wallet-sdk` 2.0.1, `@midnight-ntwrk/midnight-js-*` 5.0.1, Compact 0.37.0 / compact-runtime 0.22.0.
The proving keys are not in git: run `compact compile src/beluga.compact src/managed/beluga` under WSL, or copy `src/managed/beluga/keys/` from a machine that has them.
