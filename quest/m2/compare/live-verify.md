# [S] Add collapsed opt-in live moq-watch verification drawer to /compare

## Goal

`/compare` includes a collapsed opt-in **"Verify on live relay
(`demo/bbb.hang`)"** drawer reusing `inline-hero-player`'s click-to-play
`<moq-watch>` component—zero network traffic until clicked, live
`WebTransport` vs `qmux/WebSocket` transport readout, real `Hide / Rejoin`
toggle, viewport auto-pause, rendition cap, and a hard 3-minute auto-disconnect
timer—paired with preset-matched deep links to real Linux `tc` captures on
`bench.moq.dev` (and `/benchmarks` or `/lab` once those routes exist on `main`).

Non-goals: auto-connecting on page load, building a second duplicate
`<moq-watch>` wrapper, minting `/try` tokens, or adding new Cloudflare Worker
routes.

## Plan

Decided 2026-12-25 (maintainer, `/quest-plan`): ✅ reuse `inline-hero-player`'s
shared click-to-play `<moq-watch>` component inside a collapsed live-verify
drawer on `/compare`, paired with links to `/lab` and `bench.moq.dev` (rejected:
100% client-side with links only; standalone duplicated live-verify player).

Steps:

- Extend `src/components/live-preview.tsx` (introduced by
  `/quest/m2/inline-hero-player.md`) with optional props so `/compare` reuses it
  without duplicating player plumbing:
  - `visible` policy (`"0px"` default in the drawer) plus a live `Hide / Rejoin`
    toggle switching `<moq-watch visible>` between `"never"` and `"0px"` to
    demonstrate real zero-byte pause and live-edge rejoin.
  - Optional `maxPixels` rendition cap (`<= 1280 * 720`) so small verification
    cards do not pull top 4K rungs.
  - Pre-connect `Watch.Support.isSupported()` check that fails loud with
    `<moq-watch-support prop:show="always" />` when `video.decoding` is
    unavailable.
  - Optional `autoStopMs` hard cutoff (`180_000` ms) with visible countdown,
    `Stop`/`Extend` controls, and guaranteed `el.close()` on Stop, unmount,
    timeout, or `pagehide`.
- Mount the collapsed drawer below the comparator on `src/pages/compare.astro`,
  and link the active bufferbloat preset (`Cellular step`, `AV bloat`,
  `Deep cellular`) to its closest measured Linux `tc` scenario on
  `bench.moq.dev`, plus `/watch?project=demo&name=bbb.hang` (add `/benchmarks`
  and `/lab` links only if those routes already exist in `src/pages/` on `main`
  so `/compare` never ships 404s).
- Verify in `just dev` (zero network requests before expand + click, Safari
  `qmux/WebSocket` fallback badge, real Hide/Rejoin pause, and clean auto-stop
  teardown) and run `just ci`.

## Required

- [Ship /compare interactive bufferbloat comparator page](/quest/m2/compare/compare-page.md) - provides the `/compare` page hosting the drawer
- [Embed click-to-play moq-watch preview with live latency control and quick-start tabs](/quest/m2/inline-hero-player.md) - introduces the shared `src/components/live-preview.tsx` component

## Related

- [Mount the upstream MoQ latency lab at /lab](/quest/m2/browser-latency-lab.md) - live glass-to-glass publisher→relay→viewer lab linked from the drawer
- [Add data-backed congestion control and transport benchmark cards](/quest/m2/benchmarks-page-and-cards.md) - static `cc-sim` scorecards linked from the drawer
