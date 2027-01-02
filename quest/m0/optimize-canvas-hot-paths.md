# [M] Optimize 60fps homepage canvas rasterization hot paths

## Goal

Eliminate measured 60Hz frame drops and cut Skia rasterization time on the homepage interactive canvases (`src/components/fanout/map.ts` and `src/components/home/edge-bg.ts`) from **12.8ms median / 23.1ms p95** (`map.ts`) and **4.1ms median / 4.8ms p95** (`edge-bg.ts`) down to **<3ms p95 rasterization flush** with **zero dropped 60Hz frames (~16.7ms p95 inter-frame delta)** at `1280×800@2x`, leaving headroom for 120Hz displays (`8.33ms` budget) by fixing per-frame rasterization and algorithmic root causes instead of hiding behind render caps.

Non-goals: touching `src/components/rind/quic.tsx` (measured **0.10ms median / 0.20ms p95** flush, **16.70ms p95** inter-frame delta — already well within budget), `src/components/home/streams-bg.ts` (measured **0.10ms median / 0.30ms p95** JS), `/huh` diagrams, visual design, interaction semantics, motion-toggle behavior (`src/lib/motion.ts`), or CI/build scripts.

## Plan

Decided 2027-01-01 (maintainer, `/quest-plan`): ✅ optimize the live homepage canvas hot paths in a dedicated parallel `m0` quest backed by measured Chromium frame-time benchmarks, excluding cold manual tools (`tools/drawn/trace.ts`) and `src/stats.ts` (rejected: leaving canvas hot paths untouched; optimizing without a measured harness).

Decided 2027-01-01 (review round 1 empirical measurement): ✅ drop `src/components/rind/quic.tsx` and `src/components/home/streams-bg.ts` after Chromium profiling proved both are already <0.3ms/frame with zero dropped frames, and ground the quest on measured Skia rasterization flush times (rejected: rewriting already-fast canvases from source inspection alone).

Baseline measurements (headless Chromium, `1280×800@2x`, production `dist/`, 120 frames, 2027-01-01):
- `src/components/fanout/map.ts` (hero): JS callback `0.00ms` median / `1.50ms` p95 (Canvas2D defers rasterization), **Skia rasterization flush `12.80ms` median / `23.10ms` p95 / `24.50ms` max**, **inter-frame delta `16.70ms` median / `33.40ms` p95 / `50.00ms` max** — actively dropping 60Hz frames and exceeding an `8.33ms` 120Hz budget by 2.8×.
- `src/components/home/edge-bg.ts`: JS callback `0.10ms` median / `0.60ms` p95, **Skia rasterization flush `4.10ms` median / `4.80ms` p95 / `7.70ms` max**, **inter-frame delta `16.70ms` median / `33.40ms` p95**.
- `src/components/rind/quic.tsx` (excluded): flush `0.10ms` median / `0.20ms` p95, inter-frame delta `16.70ms` median / `16.70ms` p95 / `16.80ms` max.

Verified hot-path causes in `map.ts` and `edge-bg.ts`:
- `src/components/fanout/map.ts`:
  - Uses software `ctx.shadowBlur = 8` on heated backbone arcs (major Skia Gaussian blur rasterization cost).
  - Redraws ~1,000 static dot-grid `fillRect` calls and recreates the full-canvas radial aura `createRadialGradient` every frame.
  - Calls `computeTopology()` every frame (sorting relay pairs, allocating `Set`s, running `bridgeRelays` BFS, scanning every endpoint, and filtering packets with linear `.find()` scans `relayById`/`endpointById`), and runs `bfsTreeEdges()` every frame.
  - Allocates `ctx.createLinearGradient` for every data packet and runs `ctx.save()/translate()/rotate()/restore()` 3× per video packet every frame.
  - Guards performance with `MAX_PACKETS = 320` and `rings.length >= 48` caps.
- `src/components/home/edge-bg.ts`:
  - Redraws hundreds of static `landDots` `fillRect` calls every frame, recomputes `bfsTreeEdges()` every frame, and allocates `ctx.createLinearGradient` per pulse every frame.

Measurement & visual-parity protocol (`quest context perf`):
1. Freeze a repeatable headless Chromium harness against production `dist/` (via Nix `.#browser`) that injects a **seeded `Math.random` PRNG** and a **fixed deterministic sequence of frame deltas** before page scripts run so both A/B benchmarks and before/after screenshots exercise the exact same relay/endpoint layout and traffic bursts.
2. Measure **flushed Skia rasterization time** (`ctx.getImageData(0, 0, 1, 1)` after each frame, since Canvas2D defers rasterization out of the JS callback) plus JS callback duration and inter-frame `rAF` delta over ≥180 frames at `1280×800@2x` and `390×844@2x`, across ≥5 alternating A/B trials reporting median and p95.
3. Test one grounded hypothesis at a time, revert non-wins in full, and keep only measured gains.

Steps:

1. **Optimize `src/components/fanout/map.ts`**:
   - Replace Canvas2D `ctx.shadowBlur = 8` on heated backbone links with a translucent wide-stroke glow pass beneath the core stroke (eliminating software Gaussian blur while matching visual weight).
   - Pre-render the static dot grid and static radial aura gradient into an offscreen `<canvas>` inside `resized()`, replacing ~1,000 `fillRect` calls + gradient rasterization with a single `ctx.drawImage()` blit per frame.
   - Replace linear `.find()` lookups (`relayById`, `endpointById`) with O(1) indexed lookup (`relays[id]` / `Map<number, EndpointNode>`).
   - Dirty-gate `computeTopology()` so it only recomputes when topology inputs change (relay toggle, drag, spawn, resize, or a node drifting past a distance threshold) rather than unconditionally every frame; cache `bfsTreeEdges(relays, previewRelayId)` keyed on `(topologyVersion, previewRelayId)`.
   - Benchmark eliminating per-packet `ctx.createLinearGradient` allocations and per-frame-rect `ctx.save()/translate()/rotate()/restore()` overhead (direct rotated quad path or lightweight two-segment trail), keeping only measured wins that preserve visual appearance.
   - Re-evaluate `MAX_PACKETS` / `rings` caps once per-packet cost is minimal; keep only a documented defensive bound against unbounded click-spam if needed, not as a framerate crutch.

2. **Optimize `src/components/home/edge-bg.ts`**:
   - Pre-render the static `landDots` landmass silhouette to an offscreen `<canvas>` on `resized()` (1 `drawImage` blit per frame instead of hundreds of `fillRect`s).
   - Cache `bfsTreeEdges(pops, hit.index)` keyed on `(topologyVersion, hit.index)`.
   - Benchmark replacing per-pulse `createLinearGradient` allocations, keeping only measured wins.

3. **Verify**:
   - Capture deterministic seeded before/after screenshots of `/` (hero + edge section) in Chromium at `1280×800@2x` and `390×844@2x` and confirm visual parity.
   - Record median and p95 Skia rasterization flush and inter-frame delta A/B results in the PR description.
   - Run `just ci` cleanly (confirming `src/components/home/relays.test.ts`, `src/lib/invariants.test.ts`, and `scripts/smoke.ts` motion-toggle / rAF pause invariants all pass).

## Related

- [/quest/m0/parallel-smoke-and-worker-ci.md](/quest/m0/parallel-smoke-and-worker-ci.md) - enforces browser smoke and motion-pause invariants on `/`
