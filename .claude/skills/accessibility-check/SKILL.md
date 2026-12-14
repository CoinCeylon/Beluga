---
name: accessibility-check
description:
  Check a Beluga page or component for accessibility (WCAG 2.2 AA) - keyboard, labels, contrast,
  focus, motion. Use for any UI change or when asked about accessibility.
---

# Accessibility check (WCAG 2.2 AA)

Beluga is used outdoors on phones, by people with gloves, glare and tired eyes. Check each item;
report file:line and a fix.

1. **Keyboard**: every action works with Tab / Enter / Space; order follows the page; no focus traps
   except open dialogs (`components/Dialogs.tsx` uses native `<dialog>`). `:focus-visible` outline
   must stay visible.
2. **Names**: every input has a `<label>` or `aria-label`; icon-only buttons have `aria-label`;
   images and the wordmark have `alt`/`aria-label`; decorative dots and lines have `aria-hidden`.
3. **Structure**: one `h1` per page, headings in order; the shipment stepper is an `<ol>` with
   `aria-current="step"`; status changes are announced (sonner toasts are live regions).
4. **Contrast** on `#0d1b26`: body text >= 4.5:1, large text and UI borders >= 3:1. `text-slate-500`
   is only for small secondary hints; never for something a person must read to act.
5. **Colour is not the only signal**: warnings also have words ("disputed", "too warm"), not only
   orange/red.
6. **Touch targets** at least 24x24 px (aim 44x44 on phone) with space between them.
7. **Text**: rem units only, page usable at 200% zoom and 360 px width with no sideways scroll.
8. **Motion**: respects `prefers-reduced-motion` (global rule in `globals.css`); the 3D view and map
   must not be the only place information appears.
9. **Forms**: errors say what is wrong and how to fix it, next to the field or in a toast;
   `required` and `inputMode` set where they help.

## How

Run the app (`BELUGA_CHAIN_OFF=1 BELUGA_DEMO_MODE=1 pnpm dev`), tab through `/signin`, `/`,
`/shipment`, `/insurer`, and if Playwright is available run `@axe-core/playwright` on each page and
report only violations you confirmed.
