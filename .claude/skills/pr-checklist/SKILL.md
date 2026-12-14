---
name: pr-checklist
description:
  Run before pushing a Beluga branch or opening a pull request, or when asked to review a PR. Covers
  scope, the local CI commands, and the PR description.
---

# Beluga PR checklist

Work through this in order and stop at the first failure. Report what passed with the command you
ran.

## 1. Scope

- One branch = one feature or fix (see `CONTRIBUTING.md`). If the diff mixes unrelated changes,
  split it.
- No stray files: `git status` shows no `.env`, `*.bundle`, `test-results/`, `AGENTS.md`, data
  folders.
- Commit messages follow Conventional Commits: `type(scope): summary`, scopes
  `web sim core chain aiken midnight docs`.
- Commits are authored by the person who owns the change. No AI co-author or footer lines.

## 2. The same checks CI runs (`.github/workflows/ci.yml`)

```bash
pnpm check:secrets
pnpm format:check          # fix with: pnpm format
pnpm test                  # core, sim, chain unit tests
pnpm --filter @beluga/web typecheck
pnpm build
pnpm e2e                   # Playwright, Cardano off
cd contracts/aiken && aiken check   # only if contracts/aiken changed
```

If a run fails, re-run only the failing part while fixing it.

## 3. Read the diff as a reviewer

- Correctness: edge cases (no agreement yet, disputed handover, test mode with no chain, own wallet
  vs demo wallet).
- Roles: a server action takes the role from the session, never from the body.
- UI text is plain language; hashes stay inside `.proof`.
- New env vars are documented in `.env.example` and `docs/HOSTING.md` if hosting needs them.
- Run the `ui-ux-review` skill for UI changes and `security-review-beluga` for API, auth, wallet or
  deploy changes.

## 4. The PR

Fill `.github/pull_request_template.md`: what changed, why, how it was tested (commands + results),
screenshots for UI changes. Squash-merge once CI is green; delete the branch.
