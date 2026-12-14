---
name: testing
description:
  Write or fix tests in Beluga (node:test unit tests in packages/*, Playwright e2e in e2e/). Use
  when adding a feature, fixing a bug, or when a test fails.
---

# Testing in Beluga

## Where tests live

| Kind     | Where                                     | Runner                             | Run                                              |
| -------- | ----------------------------------------- | ---------------------------------- | ------------------------------------------------ |
| Unit     | `packages/{core,sim,chain}/src/*.test.ts` | `node --test` (strip-types)        | `pnpm test` or `pnpm --filter @beluga/core test` |
| E2E      | `e2e/shipment.spec.ts`                    | Playwright, `playwright.config.ts` | `pnpm e2e` (add `-g "name"` for one test)        |
| Contract | `contracts/aiken/validators`              | Aiken                              | `cd contracts/aiken && aiken check`              |

The e2e config starts `next dev` on port 3100 with `BELUGA_CHAIN_OFF=1`, a temp data folder and
`BELUGA_OPERATOR_CODE=OPER-ATOR1`, plus the simulator. Stop anything on 3100 first.

## Rules

1. **Bug first, then fix.** For a bug, write the failing test first (unit if the logic is in
   `packages/*` or a pure `lib/*.ts` function; e2e if it is a flow), watch it fail, then fix.
2. **Pure logic goes in `packages/core`** (terms, bands, degree-minutes, hash chain, settlement
   maths) so it can be unit-tested without a browser or chain.
3. **E2E selects like a person**: `getByRole`, `getByLabel`, `getByText`. No CSS classes or test ids
   tied to layout, so a redesign doesn't break tests. Toasts: use the `ERROR_TOAST` selector in the
   spec.
4. **No sleeps.** Wait on `expect(...).toBeVisible()` with a timeout; the sim runs on voyage time.
5. **Never skip, disable or loosen a test to get green.** Fix the cause, or ask.
6. **Determinism**: no wall-clock or random assumptions (sim timestamps are voyage time); tests must
   pass on a clean checkout (`pnpm install --frozen-lockfile`).
7. Test vectors for the hardware node live in `docs/test-vectors.json`; `pnpm field-tests` checks a
   real node against them.

## When a test fails

Read the Playwright error and `$E2E_DATA/sim.log` before changing code. Check whether the test or
the app is wrong; say which in the PR.
