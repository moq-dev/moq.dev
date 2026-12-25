# [S] Embed compact bufferbloat comparator widget on /

## Goal

Visitors landing on `moq.dev/` can immediately toggle bufferbloat presets and
impairments inside a compact embedded `<CompareLab compact client:visible />`
band below `Demos`—zero unsolicited network traffic, zero edits to existing hero
copy, and a direct link to `/compare` for full controls and model assumptions.

Non-goals: rewriting homepage hero copy or CTAs (`AGENTS.md`,
`/quest/m1/home-clarity-and-huh-spotlight.md`), or duplicating
`/quest/m2/inline-hero-player.md`'s click-to-play `<moq-watch>` player.

## Plan

Decided 2026-12-25 (maintainer, `/quest-plan`): ✅ embed a compact comparator
band on `/` below `Demos` paired with the dedicated `/compare` page (rejected:
`/compare` page only without a `/` embed; consolidating into `/huh`).

Steps:

- In `src/pages/index.astro`:
  - Add a `sec-band` section below the `Demos` band mounting
    `<CompareLab compact client:visible />` with a plain factual heading
    (`MoQ vs WebRTC vs HLS`) and a link to `/compare`.
  - Add a `/compare` entry to the `demos` array using existing hand-drawn art.
  - Keep existing hero copy, the standards paragraph asserted by
    `scripts/check-pages.ts`, and `dist/index.md` clean (no leaked interactive
    control chrome).
- Verify in `just dev` on desktop and mobile (motion on and paused, zero
  network requests on load) and run `just ci`.

## Required

- [Ship /compare interactive bufferbloat comparator page](/quest/m2/compare/compare-page.md) - provides `<CompareLab compact />` and the `/compare` route

## Related

- [Streamline homepage CTAs, surface /huh simulations, and add a hero mesh legend](/quest/m1/home-clarity-and-huh-spotlight.md) - also updates `src/pages/index.astro`
- [Embed click-to-play moq-watch preview with live latency control and quick-start tabs](/quest/m2/inline-hero-player.md) - adds the inline live player on `/`
