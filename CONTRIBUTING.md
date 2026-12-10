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
```

## Secrets

Never commit `.env`, mnemonics or API keys. `.env.example` lists the variables; wallets are testnet
only.
