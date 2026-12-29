# [M] Generate site OG cards at build time without Chromium or committed PNGs

## Goal

Every site OG card (`dist/layout/og.png`, `dist/og/page/*.png`, and `dist/og/blog/*.png`) is generated during `astro build` by a browserless renderer—no Chromium, no ImageMagick, no committed PNGs under `public/og/` (~13 MB removed from git), and no `tools/cards/og.lock.json` staleness dance. `scripts/check-og.ts` verifies that every built HTML page references a valid raster image in `dist/` and that every generated `/og/**` and `/layout/og.png` card is exactly 1200×675, and the build fails (or shrinks titles cleanly) if a card overflows.

Non-goals: migrating the ad-hoc social announcement cards (`just cards` in `tools/cards/`) or removing Playwright/Chromium from `flake.nix`'s `devShells.art`.

## Plan

Decided 2026-12-28 (maintainer): ✅ move site OG cards to build-time browserless rendering while leaving ad-hoc `just cards` in `tools/cards/` untouched (rejected: migrating both site OG cards and `just cards` off Playwright/Chromium; keeping committed PNGs and `og.lock.json`).

Steps:

- Pick and spike a browserless PNG renderer that runs cleanly in Bun on macOS ARM64, Linux x86_64 (`deploy.yml`), and Linux ARM64 (`queue-build.yml`'s `public-linux-arm64` runner) with no Chromium or system ImageMagick:
  - Evaluate `satori` + `@resvg/resvg-js` vs `@takumi-rs/image-response` (or direct SVG layout + `@resvg/resvg-js`). Note that `satori` requires `.ttf`/`.otf`/`.woff` font files rather than `.woff2`, whereas `@resvg/resvg-js` or `@takumi-rs/image-response` may differ—verify exact font loading for `Public Sans`, `DM Sans`, and `DM Mono` and native binary availability on both `linux-arm64` and `linux-x64` before committing to one.
- Implement static Astro endpoints (or a single `astro:build:done` / `src/pages/og/` pipeline) that emit 1200×675 PNGs at the exact existing URLs (44 cards currently: 1 default, 14 page, 29 blog):
  - `/layout/og.png` — default homepage card with the relay mesh artwork (`mesh: true`).
  - `/og/page/<slug>.png` — all 14 page cards (matching the current `OG_CARDS` list in `tools/cards/cards.ts`: `robotics`, `distribution`, `contribution`, `ai`, `interactive`, `conferencing`, `demo`, `boy`, `carla`, `voice`, `publish`, `watch`, `huh`, `blog`).
  - `/og/blog/<slug>.png` — every `src/pages/blog/*.mdx` post from its frontmatter (`title`, `cover`, `coverFit`), supporting `.svg`, `.png`, `.jpg`, and `.jpeg` covers in both default full-bleed `cover` (with dark gradient scrim) and `contain` modes.
  - Preserve overflow protection: measure or bound rendered text so titles that would exceed the 1200×675 layout area either shrink cleanly to fit or fail `astro build` loudly, and add a unit test with an overlong title to verify it.
- Keep `public/_redirects` entries for legacy `/og/blog/<slug>/<file>.png` → `/og/blog/<slug>.png` intact so old cached links still resolve to the generated PNGs.
- Update `scripts/check-og.ts` to fail the build whenever any generated `/og/**` or `/layout/og.png` card in `dist/` is not exactly `1200x675` (preserving the exact-size assertion that previously lived in `scripts/check-og.test.ts`), and remove the stale `just og` hint from its error message.
- Remove generated OG artifacts and stale-lock machinery:
  - Delete `public/og/` (43 PNGs: 29 blog + 14 page), `public/layout/og.png`, `tools/cards/og.ts`, and `tools/cards/og.lock.json`.
  - Strip OG-only code (`OG_CARDS`, `--og`, `ogHtml`, `meshArt`, `ogOut`, `mesh`, `art`, `blogCover`, `blogCoverFit`) from `tools/cards/cards.ts` and `tools/cards/render.ts`, keeping `just cards` working for announcement cards.
  - Remove the `og` recipe from `justfile` and update `README.md`, `tools/cards/README.md`, and `/quest/m2/browser-latency-lab.md` (replace its `tools/cards/cards.ts` + `just og` step with the new page OG config).
  - Keep `scripts/check-og.test.ts`'s `dimensions` unit tests (pointing the PNG fixture at a remaining PNG or a generated test buffer) plus a test for the new `1200x675` generated-card check, and delete the `og.lock.json` staleness/orphan tests.
- Verify:
  - Visually inspect generated PNGs across all 5 layouts: default mesh (`/layout/og.png`), page card (`/og/page/huh.png`), full-bleed SVG blog cover (`/og/blog/rind.png`), full-bleed raster blog cover (`/og/blog/first-app.png`), and `contain` blog cover (`/og/blog/hash-tag-community.png`), confirming crisp typography, green underline emphasis, no overflow, and comparable file sizes.
  - Measure total build time across all 44 cards and confirm `just ci` (`bun test`, `tsc`, `biome`, `astro build`, `scripts/check-og.ts`, `scripts/check-pages.ts`) passes without entering `nix develop .#art`.
