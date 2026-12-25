# [M] Build deterministic drop-tail bufferbloat simulator for MoQ, WebRTC, and HLS

## Goal

Pure TypeScript modules under `src/components/compare/sim/` deterministically
simulate MoQ, WebRTC, and HLS/LL-HLS across identical, isolated finite-buffer
drop-tail bottlenecks (zero random packet loss) with capacity steps,
configurable queue depth, jitter, and simulated tab-switch/rejoin, emitting
neutral paired HUD metrics and shareable URL-hash state verified by seeded unit
and property tests.

Non-goals: DOM/Canvas rendering (`/quest/m2/compare/compare-page.md`), real
`@moq/net` loopback (`/quest/m2/compare/net-loopback.md`), live relay
connections (`/quest/m2/compare/live-verify.md`), or synthetic random packet
loss.

## Plan

Decided 2026-12-25 (maintainer, `/quest-plan`): ✅ impair strictly with
finite-buffer drop-tail bufferbloat (queuing until FIFO overflow drops packets)
plus capacity steps, `1×`–`64× BDP` queue depth, `0/30/150 ms` jitter,
tab-switch/rejoin, MoQ `QUIC` vs `qmux/WebSocket` fallback, and `LL-HLS` vs
classic `HLS` toggles (rejected: synthetic random packet loss; dropping
secondary protocol sub-toggles).

Decided 2026-12-25 (maintainer, `/quest-plan`): ✅ build the pure deterministic
simulator first (unblocked by the `0.22` submodule bump) behind a clean seam in
`harness.ts` so `/quest/m2/compare/net-loopback.md` can attach an async live
`@moq/net` loopback lane during real-time browser playback while keeping the
synchronous `moq.ts` lane for SSR, pre-seeding, and paused stepping (rejected:
pure sim only with no real-wire follow-up; blocking launch on the `0.22`
submodule bump).

Steps:

- Implement pure zero-DOM modules under `src/components/compare/sim/`:
  - `prng.ts` & `link.ts`: seeded PRNG (for reproducible jitter draws only—zero
    random drops), 1,200 B payload packetization, 40 ms base RTT + `0/30/150 ms`
    jitter, token-bucket bottleneck with finite drop-tail FIFO queue (`1×`,
    `4×`, `16×`, `64× BDP`), per-link router queue occupancy / queuing delay /
    tail-drop counters, and presets calibrated to `moq-dev/bench`
    `runner/fixtures/tc.json` (`Clean 8 Mbps`, `Cellular step 2 → 0.5 → 2 Mbps`,
    `AV bloat 4 → 0.45 → 4 Mbps`, `Deep cellular 1 → 0.3 → 1 Mbps`). Each
    protocol gets its own isolated `ImpairedLink` instance with identical seed,
    schedule, queue depth, and jitter so stacks do not cross-traffic each other.
  - `media.ts`: one shared 30 fps 1 s-GOP video + 50 fps 32 kbps Opus
    frame-size generator used identically by all three stacks—3 rungs
    (`720p @ 3.5 Mbps`, `360p @ 800 kbps`, `180p @ 220 kbps` + `32 kbps` Opus)
    so every preset down to `Deep cellular` (`0.3 Mbps`) has a feasible lowest
    rung and comparisons isolate protocol behavior rather than mismatched
    ladders.
  - `moq.ts`: synchronous `moq-lite-07` stream model reusing `expiry()` from
    `src/components/huh/age.ts`—one independent QUIC stream per video group
    (newest group first `sendOrder`), dedicated higher-priority audio stream,
    per-stream ARQ on tail drops, `RESET_STREAM` on `maxAge` expiration
    (`250 ms` / `500 ms` / `2 s`) shedding only the sender's unsent bytes (never
    recalling packets already queued in `ImpairedLink` or in flight), KBR-style
    delay-aware rate backoff calibrated to `moq/bench/cc-sim/README.md`,
    `WebTransport (QUIC)` vs `WebSocket (qmux/TCP)` connection-ordered fallback
    mode, and video unsubscribe during simulated tab hide (stopping new video
    sends once the unsubscribe reaches the sender after one-way propagation
    delay, while honestly draining already-queued packets).
  - `webrtc.ts`: UDP/SRTP packetization, delay-based GCC rate control (stepping
    across the shared `720p / 360p / 180p` ladder on rising queuing delay and
    ramping back slowly), NetEQ-style adaptive jitter buffer, NACK on tail
    drops, and broken-reference freeze → 1-RTT PLI + keyframe recovery when a
    tail drop misses NACK deadline.
  - `hls.ts`: single ordered TCP byte stream + CUBIC filling its router FIFO
    until tail-drop backoff (`0.7×`), `LL-HLS` (250 ms partial segments inside
    2 s CMAF segments) vs classic `HLS` (2 s segments), uncancelable in-flight
    segment drain before ABR steps across the shared `720p / 360p / 180p`
    ladder at segment boundaries, rebuffer stalls, and live-edge
    drift/catch-up.
  - `harness.ts`: unified virtual-clock runner giving each stack its own
    identical `ImpairedLink`, exposing a synchronous `MoqLane` default plus an
    optional async live-lane swap seam (`attachLiveMoqLane`) so `net-loopback`
    can run real `@moq/net` during live playback without breaking synchronous
    SSR/pre-seed/paused stepping. Emits rolling 15 s neutral HUD snapshots per
    stack (frame delta, current + p95 glass-to-glass latency, frames rendered %,
    stall %, freeze count, audio stalls, active rung, per-stack router queue
    fill/delay/tail drops, hidden-tab bytes sent & drained, rejoin TTFF), plus
    URL-hash state serialization.
- Add seeded unit and property tests (`*.test.ts`) in `bun test` verifying:
  - Identical seeds produce identical traces; `Clean` yields 0 drops and 100%
    rendered frames across all three stacks; no drops ever occur while a link's
    router queue occupancy is below capacity; each stack's link is isolated from
    the other stacks' traffic.
  - Under `AV bloat` / `Deep cellular`, MoQ isolates audio from video queue
    pressure and bounds latency via `maxAge` group resets (explicitly reducing
    rendered % rather than fabricating frames), WebRTC GCC steps down across the
    shared ladder and recovers via PLI on tail drops, and HLS/qmux-TCP stall
    behind TCP head-of-line queuing and uncancelable in-flight segments.
  - Simulated 5 s tab hide emits 0 new video bytes from MoQ once the unsubscribe
    reaches the sender (while accurately counting packets already queued in the
    FIFO that finish draining) and measures rejoin TTFF across all three stacks.
- Verify with `just ci`.
