# [XS] Link Voice AI benchmark from /ai and /voice

## Goal

`moq.dev` links to `https://bench.moq.dev/voice/` from `/ai` and `/voice` with
neutral, number-free copy attributing the benchmark to the MoQ project, while
keeping published blog posts frozen per `VISION.md`.

## Plan

Decided (maintainer): link `https://bench.moq.dev/voice/` from `/ai` and
`/voice` only, leaving published WebRTC blog posts frozen per `VISION.md`
(rejected: also linking both published WebRTC blog posts as an exception to
`VISION.md`; linking blog posts only; closing `#426`).

Steps:

- Use `https://bench.moq.dev/voice/` (with the trailing slash to avoid the 307
  redirect from `/voice`).
- Add a neutral link in `src/pages/ai.astro`'s `reading` list and in
  `src/pages/voice.mdx` (clearly separated from the live Pipecat demo so
  readers do not conflate the demo and the benchmark suite).
- Keep link copy neutral (trade-offs without claiming a winner, quoting no
  monthly numbers) and state that the MoQ project runs the benchmark.
- Leave `src/pages/blog/webrtc-is-the-problem.mdx` and
  `src/pages/blog/webrtc-is-still-the-problem.mdx` unchanged per `VISION.md`
  ("Published posts stay frozen snapshots" and no retroactive blog errata).
- Verify in `just dev` and run `just ci`.

## Related

- [#426](https://github.com/moq-dev/moq.dev/issues/426) - source issue (closed by /quest/m2/bench-voice-promote.md)
- [Try and promote the Voice AI benchmark](/quest/m2/bench-voice-promote.md) - maintainer try-and-promote follow-up
