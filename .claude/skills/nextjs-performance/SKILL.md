---
name: nextjs-performance
description:
  Keep Beluga's Next.js app fast and correct (server vs client components, data fetching, bundle
  size, 3D and map loading). Use when adding pages, components or dependencies to apps/web, or when
  the app feels slow.
---

# Next.js performance and conventions (apps/web)

The app is Next.js 16 (App Router), React 19, Tailwind 4, R3F for 3D, an offline d3-geo SVG map,
SQLite via `node:sqlite`. Hosted on a 512 MB Render instance, so memory and bundle size matter.

## Rules

1. **Server components by default.** Add `'use client'` only for state, effects or browser APIs.
   Pages read the session with `requireAccountPage` on the server; don't fetch the session again on
   the client.
2. **Heavy client parts load lazily**: `Container3D` uses `next/dynamic` with `ssr: false` and a
   sized placeholder (no layout shift). Do the same for any new heavy widget; don't import three at
   the top of a shared file.
3. **Polling**: live views poll every 3 s; clear the interval on unmount, use `cache: 'no-store'`,
   and skip polling when the tab is hidden if you add a new poller.
4. **API routes** use the `lib/route.ts` wrapper (logging, error shape) and return small JSON. No
   N+1 SQLite queries in loops; always bind parameters, never build SQL from strings.
5. **Fonts** through `next/font` only (already set in `app/layout.tsx`). Images: SVG for brand,
   `next/image` or webp for screenshots.
6. **Dependencies**: before adding one, check its size and whether `@beluga/core` or the platform
   already does it. Pin it in the lockfile. Prefer none.
7. **R3F**: don't use drei `<Html>` (React 19 unmount race); labels are canvas-texture sprites.
8. **Build check**: `pnpm build` must pass with no new warnings; look at the route size table it
   prints and flag any page whose first-load JS grew by more than ~50 kB.

## When it feels slow

Measure first: Chrome Performance panel or Lighthouse on the built app (`pnpm build && pnpm start`),
check `/api/health`, and look at Render memory. Fix the measured cause only.
