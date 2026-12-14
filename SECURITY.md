# Security policy

Beluga is a proof of concept that runs on test networks only (Cardano Preprod and Midnight Preview).
No real funds are involved. We still take security reports seriously, because the same design is
meant to carry real payments later.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.0.x   | Yes       |
| < 1.0   | No        |

Fixes go to `main` and ship in the next 1.0.x release.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a
vulnerability** ([direct link](https://github.com/CoinCeylon/Beluga/security/advisories/new)).
Please include:

- what is affected (page, API route, contract or package) and the version or commit,
- steps to reproduce or a proof of concept,
- what an attacker could do with it.

We aim to acknowledge a report within 3 days and to share a fix plan within 14 days. We will credit
you in the advisory unless you ask us not to.

## Scope

In scope:

- The web app and its API routes (`apps/web`): sign-in, sessions, roles, invites, ingest,
  integrations and settlement.
- Signature, hash-chain and 2-of-3 agreement checks (`packages/core`) and the evidence verifier
  (`packages/chain`).
- The Aiken escrow validator (`contracts/aiken`) and the Midnight contract (`contracts/midnight`).
- The Docker image and deployment files (`Dockerfile`, `compose.yaml`, `deploy/`).

Out of scope, because they are public on purpose:

- **Demo mode.** With `BELUGA_DEMO_MODE=1` (as on the hosted demo) anyone can sign in as any role
  with one click and steps skip the fingerprint or wallet proof. This exists so judges and visitors
  can try the app. It must never be enabled for real shipments.
- **Demo wallets and test funds.** Testnet ADA and the demo wallets that hold it have no value.
- **Simulated sensors.** The simulator and its node keys are demo data; there is no physical sensor
  hardware in this release.
- Denial of service against the free hosted demo, which sleeps and resets on its own.
- Findings that need a compromised device, browser or operator account.

## How the repository protects secrets

- Wallet phrases, keys and tokens live only in the git-ignored `.env` (template:
  [.env.example](.env.example)).
- `pnpm check:secrets` scans every tracked file for keys and seed phrases, and runs in CI.
- Dependabot keeps npm packages and GitHub Actions up to date.

If you find a secret committed to this repository, report it as above.
