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

[#530](https://github.com/moq-dev/moq.dev/pull/530) measured the layers separately and tested pre-rendered subpixel sprites on 9e2de1a. Compare builds only within the same run. The earlier 3.9ms and the Linux 6.5ms below measure the same renderer on different hosts. Five alternating pairs of live builds in headless Chromium 159 at 1280×800@2x gave these medians and ranges of trial flush p95s. Both browsers reported software rendering.

| Host | Current hero | Four sprite positions per axis | Intervals over 25ms per 895, current → experiment |
|---|---|---|---|
| Ryzen 9 5900XT, Linux | 6.5ms (5.7–6.9) | 6.1ms (5.6–6.3) | 6 → 19 |
| M5 Pro, macOS | 2.0ms (1.9–2.3) | 1.7ms (1.7–1.9) | 0 → 1 |

Keep fractional sprite placement. The gain was smaller than the trial spread, drift stepped visibly, and the extra bitmaps cost 10.6 MB at four positions per axis or 42.2 MB at eight. Omitting halos, link strokes, sprites or labels individually still left Linux above 5ms p95.

Even an empty foreground took 2.5ms p95 to clear and read back on Linux. Drawing just the nodes took 3.7ms p95 (3.5–3.8). The browser also spent 18.6ms p95 in software draw and swap without readback. On the Mac, both canvases had zero intervals over 25ms in 895 each. A quieter Linux edge run also had zero, after 23 during a run with I/O contention. A separate 60Hz Metal trace measured 0.51ms p95 for raster decoding and 1.42ms for GPU swaps. Sustained 120Hz remains unverified.

The Linux nodes-only measurement exceeds 3ms, triggering the original escalation. Bring the numbers to the maintainer through the coordinator before continuing. Keep the target unchanged. The open question is which headless host should define acceptance. I recommend retaining the Linux software renderer as the reference and investigating compositing next.

Whichever host defines the headless target, the GPU still needs a 120Hz presentation test.

1. If Linux remains the reference, measure the full 2688×1367 foreground's memory traffic and the page's overlapping layers separately. Use the controls in #530 to check whether reducing full-surface copies or blends helps. Keep the dots, glow, blur, parallax and fractional motion intact.
2. Repeat the seeded alternating trials and trace presentation without readback. Repeated `getImageData` calls can move the canvas to software rendering, so flush timing alone may misrepresent what visitors see. Record host pressure and actual presentation intervals, since a steady 20ms cadence misses 60Hz without crossing 25ms. Verify 120Hz on a GPU with a 120Hz presentation source.
3. Keep only gains larger than trial spread. Check glow at 4x at several heat levels and node motion frame by frame.
