# [S] Clean up /blog/2027 orphaned assets, close .astro motion-invariant gap, and add /blog/2027 to browser smoke

## Goal

Before `#505` releases `/blog/2027` to production `moq.dev`:

- The 4 orphaned unused assets committed in `#457` (`public/blog/kixel-ai/{devil.webp,founders.svg,home.webp,media.svg}`) are deleted so dead draft files are not shipped to Cloudflare Assets.
- Every `.astro` script's motion listener goes through `onMotion()` in `src/lib/motion.ts` (`src/components/kixel-embed.astro` and `src/layouts/global.astro`), and `src/lib/invariants.test.ts` rejects direct `prefers-reduced-motion` reads in `.astro` files too (not just `.ts`/`.tsx`).
- `/blog/2027` is verified by `scripts/smoke.ts` across desktop and mobile viewports (layout/horizontal overflow, zero console/page errors, zero unprompted transports or media capture, and `KixelEmbed`'s `postMessage` + motion-toggle pause handshake), with `KixelHero`'s logo link respecting `PUBLIC_KIXEL_URL`.

Non-goals: editing `src/pages/blog/2027.mdx` prose, building the upstream `kixel.ai/embed/*` pages, or merging `#505` to `release`.

## Plan

Decided 2027-01-01 (maintainer, audit `/quest-plan`): ✅ scope all three follow-ups into one `m0` quest before `#505` releases `/blog/2027` to `moq.dev` (rejected: deleting only the 4 unused assets while leaving `.astro` motion bypasses and `/blog/2027` untested; skipping all three).

Steps:

1. **Delete orphaned `#457` assets**:
   - Confirm zero references across `src/`, `public/`, and `scripts/`, then remove `public/blog/kixel-ai/devil.webp`, `public/blog/kixel-ai/founders.svg`, `public/blog/kixel-ai/home.webp`, and `public/blog/kixel-ai/media.svg`.
2. **Close the `.astro` motion-toggle invariant gap**:
   - Update `src/components/kixel-embed.astro` and `src/layouts/global.astro` to import and call `onMotion(...)` from `@/lib/motion` instead of duplicating `document.addEventListener("motion", ...)` and `matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", ...)`.
   - Update `findMotionBypass()` in `src/lib/invariants.test.ts` to also flag direct `prefers-reduced-motion` reads inside `.astro` `<script>` blocks (while keeping CSS `@variant still` / `global.css` allowed), and add a negative-injection test proving an `.astro` script reading `prefers-reduced-motion` fails the test.
3. **Tighten `KixelHero` and add `/blog/2027` to `scripts/smoke.ts`**:
   - In `src/components/kixel-hero.astro`, point the logo link at `import.meta.env.PUBLIC_KIXEL_URL ?? "https://kixel.ai"` so staging stays on `kixel.wtf` (no full-bleed CSS rework needed: `src/layouts/global.astro` already wraps `<main>` in `overflow-x-clip`).
   - Add `"/blog/2027"` to `PAGES` and `NO_TRANSPORT_PAGES` in `scripts/smoke.ts`, add `"kixel.ai"` to `EXTERNAL_HOSTS`, and serve a lightweight smoke iframe response for `/embed/globe` and `/embed/simulator` that posts `{ kixel: { height } }` and records `{ kixel: { paused } }` messages so Chromium smoke verifies:
     - Zero horizontal overflow, zero console/page errors, zero failed resources, zero network transports or media capture.
     - Both `.kixel-embed` containers transition to `.live`, clear `inert`, and receive `{ kixel: { paused: true } }` when the site's motion toggle is paused.
4. **Verify**:
   - Run `just ci` cleanly (including `src/lib/invariants.test.ts` and headless Chromium `just smoke`) and verify both an injected `.astro` `prefers-reduced-motion` read and an injected broken `KixelEmbed` motion message fail their respective gates.

## Related

- [/quest/m2/release-2027-post.md](/quest/m2/release-2027-post.md) - production release PR `#505` should include this cleanup before merging to `release`
