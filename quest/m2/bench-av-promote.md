# [XS] Try and promote the A/V benchmark

## Goal

The maintainer has tried the live A/V benchmark at `https://bench.moq.dev/`
(heat maps, trade-off frontiers, and side-by-side MP4 comparisons) and promoted
the launch where wanted.

## Plan

`https://bench.moq.dev/` is already live from
[moq-dev/bench#241](https://github.com/moq-dev/bench/pull/241) (Epoch 1, seven
stacks measured over Linux `tc netem` impaired links, 92 cells × 3 seeds, raw
receipts, side-by-side MP4 comparisons, monthly runs on the 1st). On-site links
are tracked separately in
[/quest/m1/bench-av-link.md](/quest/m1/bench-av-link.md).

Decided 2026-12-29 (maintainer, [#459](https://github.com/moq-dev/moq.dev/issues/459)):
✅ track A/V benchmark promotion separately from
[/quest/m2/bench-voice-promote.md](/quest/m2/bench-voice-promote.md) (rejected:
combining `#426` and `#459` into one quest; skipping the promote quest).

Announcement copy is the maintainer's to write; keep framing neutral
(trade-offs without a winner, noting the MoQ project runs it, without freezing
monthly numbers).

## Waiting

- Maintainer (action): open https://bench.moq.dev/, inspect the heat maps,
  trade-off frontiers, and representative side-by-side MP4 comparisons (such as
  https://bench.moq.dev/bufferbloat/av-bloat/receiver/moq-js-direct/ and
  https://bench.moq.dev/bufferbloat/av-bloat/sender/webrtc-chrome-p2p/), then
  promote the launch where wanted; verify charts and MP4 playback work cleanly,
  then delete this quest once promoted.

## Closes

- [#459](https://github.com/moq-dev/moq.dev/issues/459)

## Related

- [/quest/m1/bench-av-link.md](/quest/m1/bench-av-link.md) - links `https://bench.moq.dev/` from `moq.dev`
- [/quest/m2/bench-voice-promote.md](/quest/m2/bench-voice-promote.md) - separate Voice AI benchmark promotion (`#426`)
- [moq-dev/bench#241](https://github.com/moq-dev/bench/pull/241) - upstream A/V benchmark publication
