---
name: ui-ux-review
description:
  Review or improve a Beluga web page or component for layout, readability and brand fit. Use when
  changing anything under apps/web/src or when asked for a UI/UX review.
---

# Beluga UI/UX review

Read `docs/BRAND.md` first. It is the source of truth for colours, type, the wordmark and the voice.

## Who uses it

Exporters, freight forwarders, buyers and insurers, often on a phone at the quayside, many not
technical. Every screen must make sense without knowing what a hash, UTxO or proof is.

## Checklist

Go through each item and report pass / fix with the file and line.

1. **One sequence, one stepper.** A multi-step process is a numbered stepper (done / current / to
   come). Finished steps fold to one line; only the current step is fully open. No stacks of
   same-looking panels.
2. **Side column for tools.** Things usable at any step (wallet, uploads, evidence) go in the side
   column on `lg:`; the main column is the flow.
3. **Use the width.** Wide pages use `max-w-[96rem] px-4 lg:px-8`; forms and reading pages may be
   narrower (`max-w-4xl` to `max-w-6xl`). Nothing under 900 px of content on a 1600 px screen unless
   it is a form.
4. **Type.** Base 17.85 px. Use Tailwind sizes or rem, never px for text. Numbers get `.num`. Line
   length under ~80 characters for paragraphs.
5. **Colour has meaning.** Glacier = cold/safe/primary, orange = near limit/warning, red = over
   limit, green = done. No decorative orange or red. No emoji as status icons: use the coloured dot
   or ✓ circle.
6. **Plain words.** Buttons say what happens ("Lock 50 test ADA until delivery"). Hashes and tx ids
   only inside `.proof` (shown by "Show proof details").
7. **Empty and waiting states** say what happens next and who acts ("Waiting for the buyer to lock
   the payment").
8. **Accessibility.** Visible focus (`:focus-visible` is global), labels on inputs,
   `aria-current="step"` on the stepper, contrast at least 4.5:1 for body text on `#0d1b26`, works
   at 360 px wide, honours reduced motion.
9. **Feedback.** Actions show a spinner state and a sonner toast; no layout shift on success or
   error.

## How to check

Run the app with `BELUGA_CHAIN_OFF=1 BELUGA_DEMO_MODE=1 pnpm dev` (and `pnpm sim` for live data),
sign in with the demo buttons on `/signin`, and screenshot `/`, `/shipment`, `/insurer` at 1600 px
and 390 px wide. Look at the screenshots before reporting. Run `pnpm e2e` after layout changes:
tests select by text and role.
