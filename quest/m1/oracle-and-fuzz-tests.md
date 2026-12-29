# [S] Add oracle and seeded property/fuzz tests for remaining site logic

## Goal

Bring every non-trivial algorithm, simulation, and parser outside
`src/components/huh/` up to the same verification bar as
`src/components/huh/route.test.ts` (exhaustive oracle) and
`src/components/huh/gossip.test.ts` (seeded randomized fuzzing), running
deterministically inside `just test` (`bun test`):

- `prefersMarkdown()` (`worker/index.ts`) verified against an independent
  RFC 9110 `Accept` header parser oracle across fuzzed media ranges, quality
  weights (`q=0`, `q=0.000`, `q=1`, malformed `q`), whitespace, uppercase/mixed
  case, parameters (`charset=utf-8;q=0.5`), and wildcards.
- `bridgeRelays()` (`src/components/home/relays.ts`) verified over randomized
  relay layouts and online/offline subsets: the output graph is always a single
  connected component across all online relays, never connects an offline relay,
  adds the exact minimum number of bridge edges (`components - 1`), and matches
  a Kruskal MST oracle for bridge-edge total distance.
- `src/components/voice/sim.ts` verified with deterministic invariants:
  `head(segments, t)` is monotonic in `t`, `head(segments, reach(segments, ts))`
  matches `ts` within tolerance for reachable timestamps, no packet arrives
  before `sent + FLIGHT`, loss windows drop every packet when `retransmit=false`
  and retransmit every lost packet after `loss.end` when `retransmit=true`, and
  `fill()` stays bounded in `[0, 1]`.
- `watchEmbed()` and `snippet()` (`src/lib/embed.ts`) verified with seeded fuzz
  inputs covering Unicode, reserved URL chars (`#`, `?`, `%`, `/`, `\`),
  dot-segments, empty params, and HTML-attribute injection payloads (`"`, `<`,
  `>`, `&`, `'`).
- `markdown()` (`src/lib/markdown.ts`) verified with seeded HTML fuzzing
  (nested controls, `aria-hidden`, `data-md-ignore`, `aria-live`, empty links,
  relative/fragment URLs, code languages, tables) proving no uncaught throws on
  valid `<main>` documents, no leaked ignored text, and absolute/root-relative
  link resolution.

Non-goals: adding third-party property-testing libraries (keep zero-dep seeded
PRNG helpers like `gossip.test.ts`), rewriting production algorithms unless a
real bug is uncovered by the new tests, or adding browser E2E tests.

## Plan

Decided 2026-12-29 (maintainer): ✅ expand `bun test` with deterministic oracle
and seeded property/fuzz tests across `worker/index.ts`,
`src/components/home/relays.ts`, `src/components/voice/sim.ts`,
`src/lib/embed.ts`, and `src/lib/markdown.ts` (rejected: skipping extra
property/fuzz tests).

Steps:

- Add `src/components/home/relays.test.ts` testing `bridgeRelays()` with a
  seeded PRNG over 200+ randomized graphs (0–15 nodes, random existing edges,
  random offline masks, collinear/duplicate coordinates) against a union-find
  connectivity + Kruskal bridge-weight oracle.
- Add `src/components/voice/sim.test.ts` testing `frames`, `transmit`,
  `arrival`, `fill`, `has`, `head`, and `reach` across randomized durations,
  loss windows, and send schedules.
- Expand `worker/index.test.ts` with an independent RFC 9110 `Accept` oracle
  over structured + fuzzed headers (fixing any real spec edge-case bugs
  uncovered in `quality()` / `prefersMarkdown()`).
- Expand `src/lib/embed.test.ts` and `src/lib/markdown.test.ts` with seeded
  fuzz cases verifying URL round-tripping, HTML escaping, control/ignore
  stripping, and link resolution invariants.
- Fix any real bugs uncovered by the oracles/fuzzers cleanly (with regression
  cases).
- Verify:
  - Run `just ci` (`bun test` must stay fast and 100% deterministic across
    repeated runs).

## Related

- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - hardens `watchEmbed()` dot-segments and empty query params
- [/quest/m0/verify-dist-staging-and-worker.md](/quest/m0/verify-dist-staging-and-worker.md) - checks `markdown()` output across all built pages
