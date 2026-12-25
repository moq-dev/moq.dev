# [M] Zero-install browser loopback latency lab (/lab)

## Goal

`moq.dev/lab` lets any visitor measure real glass-to-glass MoQ latency on their
own network and browser in one click without installing software or granting
camera permissions, by publishing a synthetic 60 fps timestamped canvas through
`cdn.moq.dev` and playing it back side-by-side over `@moq/watch` with live
controls for `delay` budget and WebTransport vs WebSocket fallback.

Non-goals: publishing hardcoded latency claims, adding server-side Worker routes
(reuse the existing `/try/token` and `/try/watch` flow in `sites/lib/try.ts`),
or changing `@moq/publish`/`@moq/watch` locally.

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ use a zero-permission
synthetic 60 fps canvas source (with optional camera switch) over the existing
private `/try/token` broadcast flow so anyone can measure real encode → edge
relay → decode latency on their own connection (rejected: requiring webcam
permissions upfront, which blocks most developer visits; simulating latency
locally instead of traversing the real edge relay).

Steps:

- Build `src/components/latency-lab.tsx` + `src/pages/lab.astro` (linked from
  `/demo`, with OG card in `tools/cards/cards.ts` generated via `just og`):
  - Starts idle (zero connections on page load); clicking **Start test** mints a
    private broadcast via `sites/lib/try.ts`'s `Try.publish(PUBLIC_API_URL)`
    (which returns both `publishToken` and `watchToken` in one response, built
    into two separate relay URLs via `Broadcast.relay`), creates an
    offscreen/visible 60 fps canvas drawing a high-contrast visual clock plus a
    compact binary frame-ID barcode (`performance.now()`), and feeds
    `canvas.captureStream(60)` into `@moq/publish` (`Publish.Broadcast` +
    `Publish.Video.Encoder`).
  - Mounts `@moq/watch` (`Watch.Player`) on a separate `Moq.Connection`
    subscribed to the same broadcast (so traffic traverses `cdn.moq.dev` rather
    than short-circuiting through a shared local `Origin`), sampling the
    decoded receiver canvas on `requestAnimationFrame` to read back the binary
    barcode and compute exact round-trip canvas-to-canvas latency
    (`now - sentAt`) on every painted frame.
  - Displays rolling p50 / p95 / current end-to-end latency, active transport
    (`WebTransport` vs `WebSocket / qmux`), bitrate, and a lightweight rolling
    sparkline, plus live toggles for:
    - Receiver `delay` preset (`instant`, `100ms`, `auto`, `500ms`),
    - Transport mode (`WebTransport` default vs `WebSocket` fallback via
      `@moq/net`'s `webtransport: { enabled: false }` connection option, when
      the browser supports WebTransport, so visitors can compare QUIC against
      TCP/WebSocket on their own path),
    - Optional camera source switch (in addition to the default zero-permission
      synthetic canvas).
  - Properly stops tracks and calls `close()` on Stop, page hide, or unmount;
    renders `<moq-publish-support>` / `<moq-watch-support>` when a browser lacks
    required WebCodecs APIs.
- Add unit tests for the binary barcode encoder/decoder (verifying round-trip
  resilience under H.264/VP9 quantization/chroma subsampling using high-contrast
  block cells with parity/checksum).
- Verify end-to-end in `just dev` in a real browser (confirming live measured
  latency updates, delay switcher shifts measured latency as expected, Stop
  cleans up connections) and run `just ci`.
- Once the PR launches `/lab`, file a follow-up GitHub issue asking the
  maintainer to try and promote it (per `quest guide` Creation).

## Required

- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - upgrades `@moq/publish` and `@moq/watch` to `0.22` (`instant` delay, arrival-jitter `auto`, and connection transport controls)

## Related

- [Point live links and API from moq.pro to kixel.ai](/quest/m2/live-kixel-ai.md) - `/lab` reuses `src/lib/try.ts` so it migrates automatically when `PUBLIC_API_URL` moves
