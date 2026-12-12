# [S] The three home page canvases share one frame loop

## Goal

`src/components/fanout/map.ts`, `src/components/home/edge-bg.ts`, and `src/components/home/streams-bg.ts` get
their device-pixel sizing, animation loop, and pointer helpers from one module, so a fix to any of them lands
once. The home page looks and behaves the same.

## Plan

Found by the code audit in [#360](https://github.com/moq-dev/moq.dev/pull/360). A copy-paste scan (`jscpd`, 60
tokens) finds seven clones among the three modules, about 100 lines: each ends with the same `tick`,
`whileLive` wiring, and `ResizeObserver`, opens `resize()` with the same device-pixel-ratio block, and defines
the same `toCanvas` and `isControl`. `map.ts` and `edge-bg.ts` also repeat the depth-first search that bridges
disconnected relays.

- Add a small module beside `src/components/home/icons.ts` that takes the surface, the canvas, and `step`,
  `render`, and `resized` callbacks, and owns the sizing, the loop, and `whileLive`. It returns the live flag and
  `toCanvas`, so each module keeps only its own simulation and drawing.
- Move `isControl` there too. Share the bridging search only if both callers fit one signature without flags.
- Land after the touch, keyboard, and Firefox fixes that
  [#355](https://github.com/moq-dev/moq.dev/pull/355) adds as `quest/m2/home-canvas-input.md`, which edits the
  same pointer handlers.
- Verify in a browser on desktop and a mobile viewport: each canvas animates, pauses offscreen and with the
  motion toggle, repaints while paused after a tap, and survives a resize. Rerun the scan and record the clone
  count in the PR.
