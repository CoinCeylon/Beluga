# Hosting Beluga for free (always on, for judges)

Judges need a link that works when the team's laptops are off. Beluga needs three things that rule
out most free "serverless" hosts:

- **A disk that survives restarts.** The app keeps its records in SQLite (`BELUGA_DATA`).
- **A process that never sleeps.** The simulator sends signed readings every few seconds.
- **HTTPS on a fixed name.** Fingerprint (passkey) sign-in and wallet sign-in only work over HTTPS.

So the plan is one small Linux VM that runs three containers from [compose.yaml](../compose.yaml):
`web` (the Next.js app), `sim` (the three simulated nodes) and `caddy` (free HTTPS from Let's
Encrypt). They use about 350 MB of memory together.

## Which free host (checked 10 Dec 2026)

| Host                         | Verdict      | Why                                                                                                                                                                   |
| ---------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Azure for Students**       | **Use this** | No credit card, only a university email. $100 credit for 12 months plus 750 h/month of a B1s VM (1 vCPU, 1 GB). Free DNS name with HTTPS. Never sleeps.               |
| Oracle Cloud Always Free     | Backup       | Bigger (Ampere A1, 2 OCPU / 12 GB since June 2026) and free forever, but needs a card for sign-up, A1 capacity is often "out of capacity", idle VMs can be reclaimed. |
| Google Cloud e2-micro        | Backup       | Free forever in some US regions, 1 GB memory, needs a card. Same steps as Azure.                                                                                      |
| Koyeb free                   | No           | 0.1 vCPU / 512 MB, no persistent disk on the free service, card with a $29 hold.                                                                                      |
| Render free, Vercel, Netlify | No           | Render's free service sleeps after 15 minutes and loses its disk; Vercel and Netlify have no disk and no always-on process.                                           |
| Hugging Face Spaces          | No           | Docker Spaces stopped being free for new accounts in 2026.                                                                                                            |
| Laptop + `pnpm tunnel`       | Stage only   | Works on stage, but the link changes every time and dies when the laptop sleeps.                                                                                      |

## Fastest: Render free (GitHub sign-in, no card, about 15 minutes)

The link never changes and nobody's laptop has to be on. Two catches: the free service sleeps after
15 minutes without visitors (the next visit shows a loading page for about a minute), and its disk
is wiped when it sleeps or redeploys. Beluga copes with both: on wake-up the simulator starts a
fresh voyage, and a fixed operator code (`BELUGA_OPERATOR_CODE`) lets you or a judge sign in again.

1. Sign in at <https://dashboard.render.com> with GitHub.
2. _New → Web Service → Public Git Repository_, paste `https://github.com/CoinCeylon/beluga`, branch
   `main`.
3. Language **Docker**, instance type **Free**, region **Singapore**.
4. Environment variables:
   - `RUN_SIM` = `1` (runs the simulator inside the same service)
   - `BELUGA_OPERATOR_CODE` = a code you choose, for example `BELUGA-JUDGE-2026`
   - `BUYER_MNEMONIC`, `SELLER_MNEMONIC`, `FORWARDER_MNEMONIC` = the three Preprod phrases from
     `demo-wallets.env` (leave all three out to run without Cardano)
   - `BELUGA_REEFER_KEY` = any long random text (turns on the reefer feed)
   - `BELUGA_OPERATOR_TOKEN` = any long random text
5. _Deploy Web Service_. The first build takes about 10 minutes. The link is
   `https://<name>.onrender.com`; check `/api/health`, then open `/signin` and enter the operator
   code.

Put the link and the operator code in the submission notes so judges can sign in.

## Steps on Azure for Students (about 30 minutes)

1. **Get the subscription.** Go to <https://azure.microsoft.com/free/students>, choose _Start free_
   and sign in with your university email. No card is asked for.
2. **Create the VM.** In the portal: _Virtual machines → Create → Azure virtual machine_.
   - Image: **Ubuntu Server 24.04 LTS**, x64.
   - Size: **B1s** (shown as free-services eligible). B2ats v2 is also on the free list if B1s is
     not offered.
   - Region: any your student subscription allows. Southeast Asia or Central India is closest to Sri
     Lanka.
   - Authentication: SSH public key (the portal makes one and downloads the `.pem` file) or a
     password.
   - Inbound ports: allow **SSH (22), HTTP (80) and HTTPS (443)**.
   - Disks: keep the default Ubuntu disk.
3. **Give it a name.** When the VM is created, open it, click the **DNS name: Not configured** link
   on the Overview page, type a label such as `beluga-unihack` and save. The VM is now
   `beluga-unihack.<region>.cloudapp.azure.com` and keeps that name even if its IP changes.
4. **Log in.** From Windows PowerShell:
   ```powershell
   ssh -i $HOME\Downloads\beluga_key.pem azureuser@beluga-unihack.southeastasia.cloudapp.azure.com
   ```
5. **Install and start Beluga** (on the VM):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/CoinCeylon/beluga/main/deploy/setup-vm.sh -o setup-vm.sh
   bash setup-vm.sh beluga-unihack.southeastasia.cloudapp.azure.com
   ```
   The script installs Docker, adds 2 GB of swap (the build needs more than 1 GB of memory), clones
   the repo, asks for the three Preprod wallet phrases (from the team's private `demo-wallets.env`;
   they are written only to `~/beluga/.env` on the VM, never to git), and starts everything. The
   first build takes 5 to 15 minutes. At the end it prints the address and the **operator setup
   code**.
6. **Become the operator.** Open `https://<your name>/signin` on your phone, enter the setup code
   and set up your fingerprint. Then follow the normal first sign-in steps in the
   [README](../README.md#run-it).

Set a budget alert in the portal (_Cost Management → Budgets_, for example $5) so nothing surprises
you.

## Steps on Oracle Cloud Always Free (if Azure is not available)

1. Sign up at <https://www.oracle.com/cloud/free/> (card needed for verification; you are not
   charged on an Always Free account). Pick a home region with A1 capacity, for example Singapore or
   Mumbai.
2. _Compute → Instances → Create_: Ubuntu 24.04, shape **VM.Standard.A1.Flex** with 1 OCPU and 6 GB
   (or VM.Standard.E2.1.Micro if A1 says out of capacity). Download the SSH key.
3. In the instance's subnet: _Security list → Add ingress rules_ for TCP 80 and 443 from
   `0.0.0.0/0`.
4. Use the free name `<public-ip-with-dashes>.sslip.io` as the host name, for example
   `152-67-1-20.sslip.io`. It points at your IP with no sign-up.
5. `ssh ubuntu@<ip>`, then step 5 above with that name. The script also opens 80/443 in Oracle's
   built-in iptables rules.

## Before the judges look

- **Start a fresh voyage** on the Operator page (Demo control). A voyage is 21 voyage days; with the
  default pace (a tick every 2 s, 30 voyage minutes per tick) it finishes in about 35 minutes and
  then shows the arrived voyage. For a voyage that is still at sea during judging, slow it down in
  `~/beluga/.env` and run `docker compose up -d` in `~/beluga`:

  | `TICK_MS` | Speed slider (voyage min/tick) | Whole voyage takes |
  | --------- | ------------------------------ | ------------------ |
  | 2000      | 30                             | 35 minutes         |
  | 10000     | 30                             | 2.8 hours          |
  | 10000     | 5                              | 17 hours           |
  | 30000     | 10                             | 25 hours           |

- **Give judges a way in.** Create invite codes on the Operator page (one per company they should
  try) and put them in the submission notes, or enrol one phone per role for a guided demo. The
  insurer and the public `/verify` page work without much setup.
- **Midnight proofs** are made on the laptop. Download the evidence file from the hosted app, then
  run `pnpm prove <evidence.json> --post https://<your name>` with the VM's `BELUGA_OPERATOR_TOKEN`
  copied into the laptop's `.env` (see `cat ~/beluga/.env` on the VM).
- Check `https://<your name>/api/health` shows `"ok":true` and `"cardano":"preprod"`.
- Put the link in the README submission table.

## Everyday commands (on the VM, in `~/beluga`)

```bash
docker compose ps                    # what is running
docker compose logs -f web sim       # live logs
bash ~/setup-vm.sh                   # update to the latest main (keeps .env and data)
docker compose restart sim           # restart the simulator only
```

Data lives in Docker volumes (`beluga-data`, `sim-data`), so restarts and updates keep every
shipment. To wipe everything and start clean: `docker compose down -v`.
