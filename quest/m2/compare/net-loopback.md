# [M] Wire real @moq/net loopback into the /compare MoQ lane

## Goal

The comparator's live MoQ lane executes real `@moq/net` (`0.22.x`)
`moq-lite-07` protocol code (`Connection.connect({ transport })` ↔
`Connection.accept({ transport })`) over an in-memory
`ImpairedWebTransportPair` backed by `ImpairedLink`, so per-group stream opens,
`sendOrder` priority scheduling, and `maxAge` `RESET_STREAM` cancellations run
through the shipped wire stack during live playback in every browser (including
Safari and Firefox without native WebTransport) with zero `VideoEncoder`
overhead, while keeping the synchronous `moq.ts` lane for SSR, initial
pre-seeding, and paused deterministic stepping.

Non-goals: dialing live network sockets or running WebCodecs encoding inside the
simulator, or patching `@moq/net` locally (protocol fixes belong upstream in
`moq-dev/moq` per `AGENTS.md`).

## Plan

Decided 2026-12-25 (maintainer, `/quest-plan`): ✅ wire real `@moq/net` loopback
into the MoQ lane as a post-0.22 follow-up after the pure deterministic
simulator ships (rejected: pure deterministic sim only; delaying initial launch
until the `0.22` submodule bump).

Steps:

- Implement `src/components/compare/sim/moq-wire.ts`:
  - Build `ImpairedWebTransportPair` (modeled on `MockTransport` + `Pipe` in
    `moq/js/net/src/mock.ts`) implementing the structural `WebTransport`
    interface with standard `ReadableStream` / `WritableStream` so it runs
    identically on Safari and Firefox without calling `globalThis.WebTransport`.
  - Slice outgoing unidirectional stream writes into 1,200 B packets crossing
    the MoQ lane's isolated `ImpairedLink`, honoring `sendOrder` priority,
    finite FIFO drop-tail overflow (zero random loss), per-stream ARQ in QUIC
    mode vs connection-ordered HoL blocking in `qmux/TCP` mode, and shedding
    only the sender's unsent stream buffer when `@moq/net` calls
    `writable.abort()` (never recalling packets already admitted to
    `ImpairedLink`'s router queue or in flight).
  - Connect `Origin.Producer` via `Connection.accept({ transport, publish })` to
    `Connection.connect({ transport, consume })`, carrying compact
    `(frameId, ts, rung, kind)` headers padded to `media.ts`'s encoded frame
    byte sizes.
  - Attach asynchronously via `harness.ts`'s `attachLiveMoqLane` seam after
    client hydration and handshake completion, driving `ImpairedWebTransportPair`
    on real browser timers (never installing `@moq/clock`'s global `Manual`
    ambient clock in the browser realm, which would hijack timers in
    `<moq-watch>`). Keep the synchronous `moq.ts` lane for SSR, the initial 8 s
    pre-seed, and synchronous `advance()` jumps while motion is paused.
- Add differential tests (`src/components/compare/sim/moq-wire.test.ts`) driven
  by `@moq/clock/test`'s `Manual` clock (isolated to `bun test`) verifying
  agreement with `moq.ts` across `Clean`, `AV bloat` drop-tail step, `maxAge`
  group resets, and `qmux/TCP` fallback modes.
- Verify in `just dev` (including Safari/WebKit or `!isWebTransportSupported()`
  fallback behavior, SSR first paint, and paused motion stepping) and run
  `just ci`.

## Required

- [Build deterministic drop-tail bufferbloat simulator for MoQ, WebRTC, and HLS](/quest/m2/compare/sim-engine.md) - provides `ImpairedLink`, `media.ts`, and `harness.ts`'s `attachLiveMoqLane` seam
- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - upgrades `@moq/net` to `0.22.x` (`Connection.connect`/`accept` with supplied `transport` and `@moq/clock/test`)
