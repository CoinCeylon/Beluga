# Beluga

**Proof that the fish stayed frozen, and payment that follows the proof.**

Beluga is a cold-chain evidence system for Sri Lankan seafood exported in reefer containers. Three
sensor nodes inside the container sign every temperature reading, countersign each other, and chain
their readings together. A reading only counts when at least two of the three nodes agree. The
resulting record drives a Cardano escrow that pays the seller according to agreed refund bands, and
a Midnight proof lets the buyer and insurer check compliance without seeing the raw log.

Built for UniHack 2026 (CoinCeylon). Testnet only (Cardano Preprod, Midnight Preview).

|                    |                                                                                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Demo video**     | [https://www.youtube.com/playlist?list=PLdxt78wWHMZU](https://www.youtube.com/playlist?list=PLdxt78wWHMZU)                                                                                      |
| **Live demo**      | [https://beluga-fh3r.onrender.com/signin](https://beluga-fh3r.onrender.com/signin) (one-click demo sign-in per role; the free host sleeps when idle, so the first load can take up to a minute) |
| **Adoption brief** | [docs/ADOPTION.md](docs/ADOPTION.md)                                                                                                                                                            |

> **Sensors are simulated.** The three in-container nodes run as software (`packages/sim`) that
> produces the same signed, hash-chained readings a real node would. No physical sensor hardware was
> built for this submission. See [About the sensors](#about-the-sensors).

## Who it is for

- **Seafood exporters (sellers)** in Sri Lanka shipping frozen tuna, prawns and other seafood to the
  EU, UK and Middle East in reefer containers, who today wait weeks for payment and lose disputes
  they cannot prove.
- **Buyers and importers**, who want to pay only for cargo that stayed within the agreed limit.
- **Freight forwarders and shipping lines**, who need a record of who had custody when a problem
  happened.
- **Insurers and surveyors**, who need a tamper-proof claim file instead of competing logger
  printouts.

### What it adds to what reefers already do

Reefer containers already log their temperature and raise alarms, and many send that data to the
shipping line. Beluga is an improvement on top of that, not a replacement. Those systems warn the
crew; they don't settle an argument between the seller, the buyer, the forwarder and the insurer,
and they don't move money. Beluga adds:

- **One record every company accepts.** Three sensors in the cargo sign and cross-check every
  reading, so no single party can change it afterwards, Beluga included.
- **Signed handovers.** Each company confirms each handover with its own fingerprint on its own
  account.
- **Payment that follows the agreed terms.** The buyer's payment is held in an escrow and released
  by the signed terms, from each company's own wallet if it links one.
- **Privacy where it matters.** The buyer and insurer can check that the cargo stayed within the
  limit without seeing the full log.

The reefer's own data and any USB logger file plug in as a second witness next to the sensors: see
[docs/INTEGRATION.md](docs/INTEGRATION.md).

Escrow script address (Preprod): `addr_test1wzjulyswgfnrhgtkwumquhww3t7v7d9jf6ggrdmce78ddfqm7smt6`

## Status

| Part                                                                                                                                                                                                                                                                                                                       | State                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Signed, hash-chained, countersigned readings (3 nodes)                                                                                                                                                                                                                                                                     | Working                                                                                               |
| 2-of-3 agreement, tamper and dead-node detection                                                                                                                                                                                                                                                                           | Working                                                                                               |
| Offline buffering at sea with catch-up at port                                                                                                                                                                                                                                                                             | Working                                                                                               |
| Live dashboard, evidence log, quality-risk score, payout band                                                                                                                                                                                                                                                              | Working                                                                                               |
| Cardano escrow (Aiken): 2-of-3 node signatures checked on-chain, 15 tests                                                                                                                                                                                                                                                  | Working                                                                                               |
| Agreement, fingerprint (passkey) handovers, report hashes, node-signed voyage summary, settlement                                                                                                                                                                                                                          | Working                                                                                               |
| Preprod transactions via Mesh + Koios: lock and settle verified on-chain ([lock](https://preprod.cardanoscan.io/transaction/78e8b8844c539cdf0215b278d6db5146cbd3e7c879fa0e946888dee553a90a75), [settle 95/5](https://preprod.cardanoscan.io/transaction/f1383b2da2d576a6f710277253aa5009dc2ca968b077ad45d2ce0e0b46dacc44)) | Working                                                                                               |
| 3D reefer view, offline route map, dynamic QR with a public check page                                                                                                                                                                                                                                                     | Working                                                                                               |
| Shelf-life forecast (time-temperature tolerance model)                                                                                                                                                                                                                                                                     | Working                                                                                               |
| Midnight compliance proof: deployed on Midnight Preview, one proof submitted (contract `f2021366b826…`, see [contracts/midnight](contracts/midnight/README.md))                                                                                                                                                            | Working                                                                                               |
| Whole-voyage Midnight proof: `pnpm prove <evidence pack>` proves every batch of 12 readings; the app checks each batch against its own signed readings and shows "N of M proven"                                                                                                                                           | Working (dry run verified; Preview run, see [DEPLOY.md](contracts/midnight/DEPLOY.md))                |
| Smart alerts: warming trend with time to breach, door left open, tilt, silent node, outvoted node, sensor drift                                                                                                                                                                                                            | Working                                                                                               |
| Agreement wizard: the seller sets amount, quantity, payout bands and deadline; plain-words preview before signing                                                                                                                                                                                                          | Working                                                                                               |
| Handover refusal: a party refuses with a reason, the dispute is hashed on Cardano and shown to the insurer                                                                                                                                                                                                                 | Working                                                                                               |
| Container seal number at packing (in the anchored report), node positions in the container                                                                                                                                                                                                                                 | Working                                                                                               |
| Hourly signed satellite summary at sea (about 320 bytes, 2 of 3 node signatures)                                                                                                                                                                                                                                           | Working (link simulated)                                                                              |
| Power-cut gap event in the evidence log                                                                                                                                                                                                                                                                                    | Working                                                                                               |
| Printable claim report with a plain-language summary (`/insurer/report`)                                                                                                                                                                                                                                                   | Working                                                                                               |
| Installable on a phone (web app manifest, home-screen icon)                                                                                                                                                                                                                                                                | Working                                                                                               |
| An account per company: operator invites, fingerprint sign-in, each company sees and signs only its own steps                                                                                                                                                                                                              | Working                                                                                               |
| Pay and get paid from your own wallet (Lace, Eternl or any CIP-30 wallet); the wallet proves ownership and signs the lock and release                                                                                                                                                                                      | Working (lock and release built by the server, signed in the wallet; demo wallets remain the default) |
| Reefer telematics feed (supply/return air, setpoint, alarms) and USB logger CSV as a second witness                                                                                                                                                                                                                        | Working (feed simulated; [docs/INTEGRATION.md](docs/INTEGRATION.md))                                  |
| Plain-language screens, with hashes and transaction ids behind "Show proof details"                                                                                                                                                                                                                                        | Working                                                                                               |
| Witness ladder: the agreement picks which record decides the payout (0 manual, 1 USB logger, 2 reefer telematics, 3 Beluga sensors). Below level 3 the escrow's keys are Beluga's bridge, the forwarder and the buyer, and any 2 sign the summary; the Aiken contract is the same                                          | Working (tested end to end at levels 0, 2 and 3)                                                      |
| Manual readings from the reefer display, each countersigned by another company with a fingerprint                                                                                                                                                                                                                          | Working                                                                                               |
| Times shown in Sri Lanka time (`NEXT_PUBLIC_BELUGA_TZ` to change); readings stay signed in UTC                                                                                                                                                                                                                             | Working                                                                                               |
| Node tests T2–T9 (`pnpm field-tests`) and shared test vectors ([docs/test-vectors.json](docs/test-vectors.json))                                                                                                                                                                                                           | 7 of 7 pass on simulated nodes                                                                        |

## Cardano and Midnight integration

**Cardano (Preprod).**

- An **Aiken escrow validator** (`contracts/aiken`) holds the buyer's payment. To settle, it checks
  on-chain that at least two of the three sensor nodes signed the voyage summary (ed25519), then
  pays the seller by the agreed payout band and refunds the rest to the buyer. A reclaim path
  returns the funds to the buyer after the deadline. 15 Aiken tests.
- **Handover reports** (packing, loading, delivery, refusals) are hashed and anchored on Cardano as
  transaction metadata, so no party can edit them later.
- Transactions are built with **Mesh** and submitted through **Koios** (no API key). Companies can
  pay and get paid from their own **CIP-30 wallet** (Lace, Eternl), proven by a CIP-8 signature.
- Script address: `addr_test1wzjulyswgfnrhgtkwumquhww3t7v7d9jf6ggrdmce78ddfqm7smt6`.

**Midnight (Preview).**

- A **Compact contract** (`contracts/midnight`) proves in zero knowledge that every reading in a
  batch stayed within the agreed limit. The buyer and insurer see "compliant" and the proof, not the
  raw temperature log, which stays private to the seller.
- Deployed on Midnight Preview (contract `f2021366b826…`); `pnpm prove <evidence pack>` proves a
  whole voyage batch by batch and the app shows "N of M batches proven".

## Sustainability

- **Less food waste.** Spoiled seafood is often found only at the destination. Live alerts (warming
  trend, door open, compressor failure) give the crew time to act, and the shelf-life forecast shows
  how much quality life is left.
- **Fair, fast payment for small exporters.** Payment is released by the evidence instead of after
  weeks of argument, which protects the cash flow of small Sri Lankan exporters.
- **Low cost and low energy.** It reuses the reefer's existing power and data, needs only small
  sensor nodes, and settles on Cardano, a proof-of-stake chain with very low energy use per
  transaction.
- **Business model.** A per-container fee (paid by the exporter or bundled by the forwarder) and an
  insurer subscription for claim files. The design extends to other cold cargo such as fruit,
  vaccines and dairy. More in [docs/ADOPTION.md](docs/ADOPTION.md).
- **Project vision and future scope.** Beluga aims to evolve into a configurable cold-chain evidence
  platform for pharmaceuticals, fresh produce, dairy products, tea, and other temperature-sensitive
  cargo. Future expansion would require product-specific temperature thresholds, validated
  quality-risk models, calibrated physical sensors, and industry-specific compliance requirements.

## Screenshots

**Sign in.** One-click demo sign-in for each company on the hosted demo. The real flow uses invite
codes and a fingerprint (passkey) or Cardano wallet per company.

![Sign-in page with demo mode](docs/screenshots/signin.webp)

**Live container.** Three sensors agree, every reading verified, cargo condition Good, shelf-life
estimate and the payout the seller would get.

![Live container dashboard](docs/screenshots/dashboard.webp)

The two screenshots below come from real runs on Cardano Preprod: every lock, handover anchor and
settlement shown is an on-chain transaction.

**Shipment and payment.** Agreement signed by all three parties, escrow locked, three handovers
anchored, settlement 100% to the seller, and the evidence pack checked in the browser.

![Shipment page after settlement](docs/screenshots/shipment.webp)

**Insurer claim file (failure voyage).** The compressor fails at sea: one excursion while the
forwarder had custody, quality Reject, 0% to the seller and the 50 tADA refunded to the buyer.

![Insurer claim file for a failed voyage](docs/screenshots/insurer.webp)

## How it works

```mermaid
flowchart LR
  subgraph Reefer["Reefer container"]
    A[Node A] --- B[Node B] --- C[Node C]
  end
  Reefer -- "signed, chained,\ncountersigned readings\n(buffered offline at sea)" --> App
  subgraph App["Beluga app (one laptop or server)"]
    I[Ingest: verify signatures,\nhash chain, 2-of-3] --> D[(SQLite)]
    D --> UI[Dashboard, 3D view,\nroute, QR check page]
    D --> W[Agreement, handovers,\nsettlement]
  end
  W -- "fingerprint (passkey)\nper party" --> W
  W -- "lock, handover hashes,\nsettle with node signatures" --> Cardano[(Cardano Preprod\nAiken escrow)]
  Reefer -. "voyage summary\nsigned by nodes" .-> Cardano
  App -. "compliance proof\n(Preview)" .-> Midnight[(Midnight)]
```

1. **Agreement.** Seller proposes terms (product, limit, payout bands, the three node keys).
   Forwarder and buyer sign with a fingerprint. The buyer locks the payment in the escrow.
2. **Voyage.** Each node signs every reading, links it to its previous one, and countersigns the
   other nodes. A reading counts only when two of three agree, so one tampered or broken node is
   outvoted and flagged.
3. **Handovers.** At packing, loading and delivery both parties confirm with a fingerprint. The app
   freezes a report, hashes it, and anchors the hash on Cardano.
4. **Settlement.** Each node recomputes the voyage summary from its own log and signs it only if it
   matches. The escrow checks at least two node signatures on-chain and pays the seller by band,
   refunding the rest to the buyer.

## About the sensors

For this submission the three in-container nodes are **simulated** (`packages/sim`). No physical
sensors were built. The simulator produces exactly what real nodes would: ed25519-signed readings, a
blake2b hash chain per node, peer countersignatures and an offline outbox. It also plays failure
scenarios: door open, compressor failure, tampered node, dead node and loss of signal at sea.

The server only checks signatures and hash chains, so a real node can replace a simulated one
without changes to the app. The intended hardware is a Raspberry Pi or ESP32 node with temperature
probes sending the payload in [Reading format](#reading-format); it has not been tested on real
hardware yet.

## Quick try (no install)

1. Open the [live demo](https://beluga-fh3r.onrender.com/signin). Wait up to a minute if the host
   was asleep.
2. Pick a role with the one-click demo buttons (operator, seller, forwarder, buyer, insurer).
3. **Dashboard:** three nodes, live temperature, 3D reefer view and route.
4. **Shipment:** the seller proposes terms, the forwarder and buyer sign, the buyer locks the
   payment, each handover is confirmed, then the voyage is settled with Cardanoscan links.
5. **Operator > Demo control:** tamper with node C and watch it get outvoted, or start a failure
   voyage to see the refund case and the insurer's claim file.

## Run it locally

**Requirements:** Node.js 22.12 or newer (22 LTS or 24), pnpm 10 (`npm install -g pnpm`), Git. No
API keys or VPS are needed: Cardano Preprod is reached through Koios.

**1. Install**

```bash
git clone https://github.com/CoinCeylon/Beluga.git
cd Beluga
pnpm install
```

**2. Configure (optional)**

```bash
cp .env.example .env
```

Every setting is explained in [.env.example](.env.example). With no `.env` the app runs the whole
flow and labels chain steps "not on chain". For one-click demo sign-in like the hosted demo, set
`BELUGA_DEMO_MODE=1`. For real Preprod transactions, see [Cardano Preprod](#cardano-preprod).

**3. Run**

```bash
pnpm dev          # terminal 1: app on http://localhost:3000
pnpm sim          # terminal 2: three simulated sensor nodes
```

Open http://localhost:3000/signin.

**4. Test**

```bash
pnpm test                       # unit tests for every package (core, sim, chain, web)
pnpm exec playwright install chromium   # once
pnpm e2e                        # end-to-end browser tests (starts the app and simulator itself)
cd contracts/aiken && aiken check       # 15 escrow validator tests (needs Aiken)
```

**First sign-in.** Each company has its own account. On first start the app prints an operator setup
code in the terminal (or set `BELUGA_OPERATOR_CODE` in `.env`). Open `/signin`, enter it and set up
your fingerprint: you are now the operator. On the **Operator** page, create a one-time invite code
for the seller, forwarder, buyer and insurer and send each to that company. They open
`/signin?code=…` on their own phone and set up their own fingerprint. From then on each company sees
only its own buttons, and the server takes the role from the sign-in, so one person's fingerprint
can't act for another company. For a stage demo with one presenter, enrol all three companies on one
phone (three invite codes); the phone then asks which account to use.

As the operator, use the **Demo control** panel to open the door, fail the compressor, tamper with
or kill a node, or lose signal at sea. Scripts that drive the demo (`pnpm field-tests`,
`pnpm prove --post`) need `BELUGA_OPERATOR_TOKEN` set to the same value as the app's `.env`.

**Docker.** `docker compose up -d --build` runs the app, the simulator and HTTPS in one stack. The
same image runs the hosted demo on Render. Details: [docs/HOSTING.md](docs/HOSTING.md).

Optional MQTT: `docker compose -f infra/docker-compose.yml up -d`, then run the simulator with
`MQTT_URL=mqtt://localhost:1883`.

### Cardano Preprod

Without wallets the app still runs the whole flow and labels steps "not on chain". To send real
Preprod transactions, put three demo wallets in `.env` at the repo root (`BUYER_MNEMONIC`,
`SELLER_MNEMONIC`, `FORWARDER_MNEMONIC`; testnet only) and fund the buyer from the
[Cardano testnet faucet](https://docs.cardano.org/cardano-testnets/tools/faucet).
`pnpm --filter @beluga/chain cli wallets` prints the addresses and balances.

Fingerprint sign-off uses passkeys (WebAuthn), which browsers allow on `localhost` or over HTTPS.

### Windows

Everything except the Midnight compiler runs natively in PowerShell.

1. Install Node.js 22 LTS or 24 from nodejs.org, then check `node -v`.
2. `npm install -g pnpm`
3. `pnpm install`, then `pnpm dev` and `pnpm sim` in two terminals.
4. Aiken (Cardano contract): `npm install -g @aiken-lang/aiken`, then `cd contracts/aiken` and
   `aiken check`.
5. **Phone on stage (HTTPS for fingerprints):** install the tunnel once with
   `winget install --id Cloudflare.cloudflared`, or download `cloudflared.exe` and put it in the
   repo root (it is git-ignored; `pnpm tunnel` finds it there). For the demo run `pnpm build`, then
   `pnpm start` in one terminal, `pnpm sim` in a second and `pnpm tunnel` in a third. Open the
   `https://….trycloudflare.com` address it prints on the phone. The address changes each time, and
   passkeys are tied to the address, so on a new address each company signs up again with a fresh
   invite code. A fixed address avoids this: a named Cloudflare tunnel on your own domain.
6. Midnight's Compact compiler does not run on Windows. Install WSL 2 with Ubuntu (`wsl --install`)
   and follow Midnight's Windows guide. Docker Desktop with the WSL 2 backend runs the Midnight
   proof server.

## Layout

```
apps/web         Next.js app: ingest API, live dashboard, shipment flow (agreement, handovers, settlement)
packages/chain   Cardano Preprod transactions for the escrow (Mesh + Koios)
packages/core    Canonical JSON, ed25519, blake2b, 2-of-3 agreement, risk scoring (shared)
packages/sim     Simulator for the three in-container nodes
contracts/aiken  Cardano escrow validator (Aiken, 15 tests)
contracts/midnight  Midnight compliance contract (deployed on Preview)
infra            Optional MQTT broker
```

## Evidence pack

`GET /api/evidence/<container>` (the "Download evidence pack" button on the shipment page) returns
every signed reading, countersignature, summary signature, handover report and escrow transaction in
one JSON file. Anyone can re-check it without trusting the Beluga server:

```bash
pnpm verify-evidence beluga-evidence-MSKU1234567.json            # signatures, hash chains, 2-of-3 summary, report hashes
pnpm verify-evidence beluga-evidence-MSKU1234567.json --online   # also matches the anchors, lock and settle on Cardano Preprod
```

Change one temperature in the file and the signature, hash-chain and summary checks fail.

## Reading format

```json
{
  "v": 1,
  "container": "MSKU1234567",
  "node": "B",
  "seq": 10482,
  "ts": "2026-12-08T09:14:00Z",
  "t_air_c": -19.4,
  "t_probe_c": -20.1,
  "rh": 71.2,
  "case_c": 12.5,
  "door": false,
  "tilt_deg": 1.8,
  "lat": 10.31,
  "lon": 66.75,
  "prev": "<blake2b-256 of previous reading>",
  "sig": "<ed25519 over canonical JSON without sig>"
}
```

Canonical JSON: keys sorted, no whitespace, UTF-8.

## Quality risk

Degree-minutes above −18 °C on the trusted series, banded Good / Watch / At risk / Reject, mapping
to 100 / 95 / 70 / 0 % seller payout. Thresholds are in `packages/core/src/risk.ts` and are demo
values to be agreed per contract.

## Shelf-life forecast

Each hour at temperature T uses up 1 / HQL(T) of the product's high-quality life (the
time-temperature tolerance approach for frozen food). HQL values are demo figures in
`packages/core/src/shelflife.ts`, to be replaced with the buyer's specification.

## Hackathon submission (UniHack 2026)

| Requirement             | Where                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Public repo, Apache 2.0 | This repo, [LICENSE](LICENSE)                                                                              |
| Testnet only            | Cardano Preprod and Midnight Preview; no mainnet keys or funds anywhere                                    |
| No secrets in the repo  | Wallets live in the git-ignored `.env`; `pnpm check:secrets` scans every file in CI                        |
| Demo video              | [https://www.youtube.com/playlist?list=PLdxt78wWHMZU](https://www.youtube.com/playlist?list=PLdxt78wWHMZU) |
| Live demo               | [https://beluga-fh3r.onrender.com/signin](https://beluga-fh3r.onrender.com/signin)                         |
| Adoption brief          | [docs/ADOPTION.md](docs/ADOPTION.md)                                                                       |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the branch, commit and pull request workflow.

## License

Apache 2.0. See [LICENSE](LICENSE).
