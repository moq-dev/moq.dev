# [S] Unify tools/cards onto Takumi + Shiki and retire posted cards

## Goal

`tools/cards/render.ts` renders 2400×1350 announcement PNGs directly through
`@takumi-rs/core` and `shiki` (sharing the same Rust renderer and syntax
highlighter the site already uses for build-time OG cards and blog code blocks),
removing Playwright Chromium from `just cards`, deleting `highlight.js` from
`package.json`, retiring the 14 already-posted/outdated cards from
`tools/cards/cards.ts`, and adding a fast `bun test` regression test so card
rendering and overflow checks run in `just ci`.

Non-goals: changing site build-time OG cards in `src/lib/og/render.ts`, deleting
`tools/cards/` entirely, or removing Playwright from `flake.nix` if
[/quest/m0/browser-smoke-ci.md](/quest/m0/browser-smoke-ci.md) uses it for
headless browser smoke checks.

## Plan

Decided 2026-12-29 (maintainer): ✅ port `tools/cards/render.ts` onto
`@takumi-rs/core` + `shiki`, drop `highlight.js`, and retire the 14 outdated
cards from `tools/cards/cards.ts` (rejected: keeping a duplicate Playwright +
`highlight.js` card stack; leaving outdated `moq-auth` wildcard / `noq` cards
in `cards.ts`).

Steps:

- **Port `tools/cards/render.ts` to `@takumi-rs/core` + `shiki`**:
  - Render 2400×1350 PNGs (1200×675 layout at 2x or native 2400×1350 with local
    `Public Sans` / `DM Sans` / `JetBrains Mono` fonts already in
    `src/assets/fonts/` and `tools/cards/jetbrains-mono-latin.woff2`) using
    `@takumi-rs/core`'s `Renderer` and `measure()` for overflow checks instead
    of launching Playwright Chromium.
  - Replace `highlight.js` with `shiki` (already in root `devDependencies`) for
    `shell`, `rust`, `toml`, and `ts` code blocks, keeping the `$ ` prompt
    styling.
  - Keep CLI ergonomics (`just cards [slugs...] [--html]`) and fail loudly on
    missing icons or content overflow.
- **Prune `package.json`, `justfile`, `tools/cards/cards.ts`, and `tools/cards/README.md`**:
  - Remove `highlight.js` from `package.json` and regenerate `bun.lock`.
  - Update `justfile`'s `cards` recipe to run `bun tools/cards/render.ts "$@"`
    directly without entering `nix develop .#art` or requiring
    `PLAYWRIGHT_NODE_PATH` (drop `tools/cards/bbb.jpg` if no active card
    references it, and keep only a clean template/example or empty `CARDS`
    array after retiring the 14 already-posted cards whose git history is the
    archive per `tools/cards/README.md:16`).
  - Update `tools/cards/README.md`, root `README.md` (`Setup` and `Development`
    command table lines stating `just cards` uses `nix develop .#art`), and the
    `flake.nix` Playwright comment (`just cards imports Playwright...`) to
    reflect that `just cards` now runs on Takumi without Nix or Chromium.
- **Add `tools/cards/render.test.ts`**:
  - Render representative fixture cards (headline-only, tiles with icons, code
    block, and image card) verifying exact 2400×1350 PNG output and verifying
    overflowing titles/code throw cleanly in `bun test`.
- Verify:
  - Visually inspect rendered sample cards (comparing against the existing
    layout/typography).
  - Run `just ci` cleanly.

## Related

- [/quest/m0/browser-smoke-ci.md](/quest/m0/browser-smoke-ci.md) - coordinates whether `flake.nix` keeps Playwright for browser smoke
- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - companion OG card test coverage
