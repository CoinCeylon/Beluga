---
name: security-review-beluga
description:
  Security review of Beluga changes against OWASP Top 10 with this app's specific risks. Use before
  merging changes to API routes, auth, wallets, ingest or deployment files, or when asked for a
  security review.
---

# Beluga security review

Review the diff (or the named files) and report findings with file:line, severity (high / medium /
low), confidence, and a concrete fix. Only report what you can point to in the code.

## Beluga-specific risks to check first

1. **Who may act.** Every POST in `apps/web/src/app/api/shipments/[id]/route.ts` must take the role
   from the session (`lib/auth.ts`), never from the request body, and check the step belongs to that
   role and is in order.
2. **Demo mode.** `BELUGA_DEMO_MODE=1` lets anyone sign in as any company. It must stay off unless
   the env var is set, must never be on with real (mainnet) wallets, and the UI must say it is a
   demo.
3. **Step proof.** Steps need a passkey assertion, a CIP-30 wallet proof (CIP-8 signData over a
   server nonce), or demo. Check nonces are single-use and expire, and the signed payload binds the
   action and container.
4. **Machine keys.** `/api/ingest` (node signatures, ed25519 over a hash chain),
   `/api/integrations/reefer` (`x-beluga-key`) and operator scripts (`x-beluga-token`) must compare
   secrets in constant time and reject missing keys. Unsigned or out-of-order readings must not
   change the record.
5. **Secrets.** No mnemonics, operator codes or keys in code, logs, client bundles or
   `NEXT_PUBLIC_*`. `pnpm check:secrets` must pass. `.env` stays out of git and Docker images.
6. **Uploads.** Logger CSV upload: size limit, row limit, parse as data only, never echo raw content
   into HTML.
7. **Injection / XSS.** SQLite queries are parameterised; no `dangerouslySetInnerHTML` with user
   data (the only allowed one is the static proof-toggle script in `layout.tsx`).
8. **Chain.** Settlement amounts come from the signed voyage summary and the terms, not from the
   client. Own-wallet flows: the server rebuilds the transaction it asks the wallet to sign and
   checks the witness set.
9. **Headers and errors.** API errors return a short message, never a stack trace. Cookies are
   HttpOnly, SameSite=Lax, Secure in production.
10. **Supply chain.** New dependencies are pinned in `pnpm-lock.yaml` and come from the official
    package.

## Then the general pass

Use the OWASP Top 10:2025 categories (access control, crypto failures, injection, insecure design,
misconfiguration, vulnerable components, auth failures, integrity failures, logging, SSRF) for
anything the list above did not cover. If the `owasp-security-audit` or `claude-security` plugin
skills are available, use them for a deeper scan and paste their verified findings here.
