# Hosting Beluga

Beluga runs as one Docker image that contains the web app and the sensor simulator. The public demo
runs on Render's free plan; the same image runs on any Linux server with Docker.

## Render (free, no card)

The free service sleeps after 15 minutes without visitors (the next visit shows a loading page for
about a minute), and its disk is wiped when it sleeps or redeploys. Beluga copes with both: on
wake-up the simulator starts a fresh voyage, and a fixed operator code lets the operator sign in
again.

1. Sign in at <https://dashboard.render.com> with GitHub.
2. _New → Web Service → Public Git Repository_, paste `https://github.com/CoinCeylon/Beluga`, branch
   `main`.
3. Language **Docker**, instance type **Free**.
4. Environment variables:
   - `RUN_SIM` = `1` (runs the simulator inside the same service)
   - `BELUGA_DEMO_MODE` = `1` (one-click demo sign-in for each role)
   - `BELUGA_OPERATOR_CODE` = a code you choose
   - `BUYER_MNEMONIC`, `SELLER_MNEMONIC`, `FORWARDER_MNEMONIC` = three Cardano Preprod test wallet
     phrases (leave all three out to run without Cardano)
   - `BELUGA_REEFER_KEY` = any long random text (turns on the reefer feed)
   - `BELUGA_OPERATOR_TOKEN` = any long random text
5. _Deploy Web Service_. The first build takes about 10 minutes. Check `/api/health`, then open
   `/signin`.

## Any Linux server (Docker Compose)

[compose.yaml](../compose.yaml) runs three containers: `web` (the Next.js app), `sim` (the three
simulated nodes) and `caddy` (free HTTPS from Let's Encrypt). Together they use about 350 MB of
memory. Data lives in Docker volumes, so restarts keep every shipment.

```bash
git clone https://github.com/CoinCeylon/Beluga.git beluga && cd beluga
cp .env.example .env        # fill in the values you need
docker compose up -d --build
```

[deploy/setup-vm.sh](../deploy/setup-vm.sh) does the same on a fresh Ubuntu VM (installs Docker,
adds swap, asks for the `.env` values).

```bash
docker compose ps                    # what is running
docker compose logs -f web sim       # live logs
docker compose restart sim           # restart the simulator only
docker compose down -v               # wipe everything and start clean
```

## Voyage speed

A voyage is 21 voyage days. At the default pace (`TICK_MS=2000`, 30 voyage minutes per tick) it
finishes in about 35 minutes. Raise `TICK_MS` in `.env` to keep a voyage at sea for longer:

| `TICK_MS` | Speed slider (voyage min/tick) | Whole voyage takes |
| --------- | ------------------------------ | ------------------ |
| 2000      | 30                             | 35 minutes         |
| 10000     | 30                             | 2.8 hours          |
| 10000     | 5                              | 17 hours           |
| 30000     | 10                             | 25 hours           |

## Midnight proofs

Midnight proofs need the Midnight proof server (Docker). Download the evidence pack from the hosted
app, then run `pnpm prove <evidence.json> --post https://<your host>` with the server's
`BELUGA_OPERATOR_TOKEN` in your local `.env`. See
[contracts/midnight/README.md](../contracts/midnight/README.md).
