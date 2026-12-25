# [M] Ship /compare interactive bufferbloat comparator page

## Goal

`moq.dev/compare` lets visitors interactively toggle drop-tail bufferbloat
presets, queue depth (`1×`–`64× BDP`), bandwidth caps, jitter (`0/30/150 ms`),
tab-switch/rejoin, and MoQ `QUIC`/`qmux-TCP` + `LL-HLS`/`HLS` modes to compare
MoQ, WebRTC, and HLS side by side via synchronized Canvas2D viewports, optical
frame-ID barcodes, real-time latency/stall HUDs, and an aligned 3-row rolling
timeline—pre-seeded on SSR, motion-toggle compliant, zero relay egress, and
linked from `/demo` and `/huh`.

Non-goals: homepage embedding (`/quest/m2/compare/home-embed.md`), real
`@moq/net` loopback (`/quest/m2/compare/net-loopback.md`), opt-in live
`<moq-watch>` drawer (`/quest/m2/compare/live-verify.md`), or inventing
marketing taglines (`AGENTS.md`).

## Plan

Decided 2026-12-25 (maintainer, `/quest-plan`): ✅ ship a dedicated `/compare`
page (paired with a compact `/` embed in `/quest/m2/compare/home-embed.md`)
exposing the full drop-tail bufferbloat impairment matrix and secondary protocol
sub-toggles (rejected: `/compare` only without `/` embed; consolidating into
`/huh`; core controls only).

Steps:

- Implement `src/components/compare/scene.ts`: pure Canvas2D frame renderer
  painting smooth high-velocity motion, a 16-bit optical frame-ID barcode strip
  along the top edge (`12` ID bits + `4` checksum bits `(id * 7 + 3) & 0xf`,
  matching `moq/bench/browser/page/media.ts`), burned-in `F#` and `MM:SS.mmm`
  timecode, actual downscaled rendering when WebRTC GCC steps down resolution,
  and inline freeze/group-reset status badges.
- Implement `src/components/compare/lab.tsx` (accepting `compact?: boolean` for
  homepage reuse), built on `src/components/huh/{ui,canvas,clock}.tsx/.ts` and
  `src/lib/motion.ts`:
  - Pre-seed 8 s of virtual time during setup so SSR and first paint show live
    frames, metrics, and timelines immediately; pause offscreen/hidden/when
    `MotionToggle` is off, stepping deterministically via `advance()` on control
    interactions while paused.
  - Render a top `Live Source` reference strip (`F#` + timecode + active link
    profile) and a **per-card router drop-tail queue gauge** (queue fill %,
    queuing delay ms, tail-drop counter) on each protocol card so visitors see
    each stack's own queue buildup side by side.
  - Provide controls for presets (`Clean`, `Cellular step`, `AV bloat`,
    `Deep cellular`), bandwidth cap + `4 → 0.45 Mbps` step pulse, queue depth
    (`1×/4×/16×/64× BDP`), jitter (`0/30/150 ms`), `Hide tab (5 s) → Rejoin`,
    and (in full mode) MoQ `QUIC`/`qmux-TCP` + `maxAge` and `LL-HLS`/`HLS`
    toggles plus shareable URL-hash permalink (`Reset seed`).
  - On Safari/WebKit and Firefox <153 (lacking usable WebTransport), show a
    plain, non-blocking note explaining that live MoQ falls back to WebSocket
    (`qmux` over TCP) with a 1-click button to toggle MoQ to `qmux/TCP`.
  - Render 3 synchronized viewport + audio-heartbeat + per-card queue gauge +
    tabular `DM Mono` HUD cards (always pairing latency with rendered %, stall
    %, and active rung neutrally) above an aligned 3-row rolling 12 s timeline,
    followed by a collapsible `<details>Model assumptions & parameters` GFM
    table (disclosing the shared `720p / 360p / 180p` rung bitrates, isolated
    per-stack links, and transport constants).
- Add `src/pages/compare.astro` (`bare` layout via `src/layouts/global.astro`,
  `<MotionToggle />`, plain factual prose, links to
  `https://doc.moq.dev/concept/use-case/compare`, `https://bench.moq.dev`, and
  `/watch?project=demo&name=bbb.hang`; link `/lab` and `/benchmarks` only if
  those routes already exist in `src/pages/` so `/compare` never ships 404s),
  ensuring interactive canvas/HUD chrome stays out of `dist/compare.md` while
  prose and the assumptions table render cleanly.
- Register `og-compare` in `tools/cards/cards.ts` using existing hand-drawn art
  under `public/` and generate `public/og/page/compare.png` via `just og`.
- Add `/compare` SSR content assertions to `scripts/check-pages.ts` (matching
  `/huh`), and cross-link `/compare` from `src/pages/demo.mdx` and
  `src/pages/huh.astro` (`#quic`, `#congestion`, `#groups`, `#why`).
- Verify in `just dev` on desktop and mobile (motion on and paused, zero network
  requests), inspect `dist/compare.md`, run `just ci`, and file a follow-up
  GitHub issue asking the maintainer to try and promote `/compare`.

## Required

- [Build deterministic drop-tail bufferbloat simulator for MoQ, WebRTC, and HLS](/quest/m2/compare/sim-engine.md) - supplies the isolated per-stack bottleneck links, protocol engines, HUD snapshots, and URL-hash codec

## Related

- [Link moq.dev to doc.moq.dev answers for AI-agent evaluation questions](/quest/m1/agent-eval-links.md) - links canonical comparison prose on `doc.moq.dev`
- [Add data-backed congestion control and transport benchmark cards](/quest/m2/benchmarks-page-and-cards.md) - pairs committed `cc-sim` scorecards with `/compare`
- [Mount the upstream MoQ latency lab at /lab](/quest/m2/browser-latency-lab.md) - provides live relay self-loopback measurement linked from `/compare`
