# Contributing to Beluga

## Branches

`main` always runs. Never commit to it directly: every change goes through a short-lived branch and
a pull request.

| Prefix   | Use for                        | Example                |
| -------- | ------------------------------ | ---------------------- |
| `feat/`  | a new feature                  | `feat/midnight-deploy` |
| `fix/`   | a bug fix                      | `fix/3d-node-labels`   |
| `docs/`  | README, adoption brief, guides | `docs/demo-script`     |
| `chore/` | tooling, CI, dependencies      | `chore/dev-workflow`   |

One branch = one feature or fix. Keep it small enough to review in a few minutes, and delete it
after merge.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, for
example `fix(web): draw 3D node labels in-scene`. Scopes: `web`, `sim`, `core`, `chain`, `aiken`,
`midnight`, `docs`.

## Pull requests

1. `git switch -c feat/my-change main`
2. Commit, then `git push -u origin feat/my-change`
3. Open a PR into `main` using the template; CI must be green.
4. Squash-merge, then delete the branch.

## Before you push

```powershell
pnpm test                                   # core, sim, chain and Midnight circuit tests
pnpm --filter @beluga/web typecheck        # web type-check
cd contracts/aiken; aiken check             # validator tests
pnpm format:check                           # Prettier (CI fails on unformatted files)
pnpm e2e                                    # browser test of the whole flow (Cardano off)
```

## Logging and errors

- Server code logs with `log` from `apps/web/src/lib/log.ts`, never `console.*`. Pass facts as
  fields: `log.info('escrow locked', { container, tx })`. Keys that look secret (mnemonic, token,
  signature, cookie, code) are masked automatically, but don't log secrets on purpose.
- Every API route is wrapped with `route(name, handler)` from `lib/route.ts`. It gives each request
  an id, logs method, path, status and duration, and turns an unexpected error into a 500 that
  quotes the request id. Refusals the person can fix stay 400 with a plain message.
- Shipment events (agreement, handovers, claims, settlement) are written to the `events` table,
  which is the audit trail, and to the log.
- `LOG_LEVEL=debug` also shows sensor batches and page polls. Production logs are JSON lines.
- `GET /api/health` reports database and chain mode for a monitor. Start-up warns about risky
  configuration (see `lib/env.ts`).

## Secrets

Never commit `.env`, mnemonics or API keys. `.env.example` lists the variables; wallets are testnet
only.
