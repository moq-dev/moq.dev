# MoQ vs WebRTC vs HLS bufferbloat comparator

## Goal

Give visitors on `moq.dev/compare` and `moq.dev/` an instant, deterministic
in-browser comparator showing how MoQ, WebRTC, and HLS/LL-HLS behave under
finite-buffer drop-tail bufferbloat, jitter, capacity steps, and
tab-switch/rejoin—with zero unsolicited relay egress and full Safari/Firefox
support.

## Plan

All impairment is modeled strictly as finite-buffer drop-tail bufferbloat
(queuing until FIFO overflow drops packets, never random packet loss, matching
`moq`'s `AGENTS.md` and `moq/bench/cc-sim`). Each protocol runs over its own
isolated `ImpairedLink` instance with identical seed, capacity schedule, queue
depth, and jitter so stacks are compared on equal links without cross-traffic
interference. Every metric pairs latency with completeness, stalls, and
resolution neutrally (matching `moq-dev/bench`). UI and animation primitives
reuse `src/components/huh/{ui,canvas,clock}.tsx/.ts`,
`src/components/huh/age.ts`, and `src/lib/motion.ts`.
