# [M] Finish the homepage hero canvas frame budget

## Goal

The desktop hero canvas (`src/components/fanout/map.ts`, 1280×800@2x) flushes rasterization in under 3ms p95 and drops no 60Hz frames in headless Chromium, and stays within the 8.33ms 120Hz budget on a real GPU, looking the same as today. The edge canvas (`src/components/home/edge-bg.ts`) drops no 60Hz frames on a quiet host either.

Non-goals: the edge canvas's flush time, which met the target, visual changes, frame-rate caps, or the motion toggle.

## Plan

Decided 2027-01-02 (orchestrator, `/quest-run`): ✅ land the measured gains in [#527](https://github.com/moq-dev/moq.dev/pull/527) and keep this quest for the rest of the goal (rejected: deleting the quest, which drops an unmet goal; holding the gains back until the target is met).

[#527](https://github.com/moq-dev/moq.dev/pull/527) brought these numbers on a busy shared host (five alternating trials, 895 intervals per build). Its description has the method and the variants it rejected.

| Surface at 2x | Flush p95, before → after | Intervals over 25ms, before → after |
|---|---|---|
| Hero 1280×800 | 40.3 → 3.9ms | 895 → 22 |
| Edge 1280×800 | 1.6 → 0.7ms | 6 → 16 |
| Hero 390×844 | 14.5 → 1.9ms | 8 → 6 |
| Edge 390×844 | 1.3 → 0.5ms | 10 → 3 |

The host was too noisy to say whether the remaining long intervals come from the page. An earlier session measured the old desktop hero at 24.2ms, so compare builds only within one run.

1. Build a seeded harness as that PR describes, and run it on a quiet host. Also trace raster, GPU, and presentation time without `getImageData`: repeated readback can move a canvas to software rendering, so the flush time alone may not represent visitors.
2. Measure the cost of each layer by leaving it out: link halos, links, node sprites, and labels.
3. Test pre-rendered subpixel variants of each node sprite. Whole-pixel snapping saved about 1.2ms but made drifting nodes jump.
4. Keep only gains beyond the spread between trials. Compare the link glow at 4x zoom at several heat levels and node motion frame by frame, because page-wide pixel averages hid a hard-edged glow.
5. If a measured floor stays above 3ms, bring the numbers to the maintainer instead of lowering the target.
