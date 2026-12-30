# [S] Add oracle and seeded property/fuzz tests for Worker, embed, and Markdown logic

## Goal

Bring production parsers, routers, and URL builders outside `src/components/huh/`
up to the same verification bar as `src/components/huh/route.test.ts`
(exhaustive oracle) and `src/components/huh/gossip.test.ts` (seeded randomized
fuzzing), running deterministically inside `just test` (`bun test`):

- `prefersMarkdown()` (`worker/index.ts`) verified against an independent
  RFC 9110 `Accept` header parser oracle across fuzzed media ranges, quality
  weights (`q=0`, `q=0.000`, `q=1`, malformed `q`), whitespace, uppercase/mixed
  case, parameters (`charset=utf-8;q=0.5`), and wildcards.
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
PRNG helpers like `gossip.test.ts`), writing MST/simulation oracles for
decorative background canvases (`src/components/home/relays.ts`) or frozen blog
post diagrams (`src/components/voice/sim.ts`), rewriting production algorithms
unless a real bug is uncovered by the new tests, or adding browser E2E tests.

## Plan

Decided 2026-12-29 (maintainer): ✅ expand `bun test` with deterministic oracle
and seeded property/fuzz tests for core site logic (rejected: skipping extra
property/fuzz tests).

Decided 2026-12-30 (maintainer): ✅ trim scope to production request/URL/HTML
code (`worker/index.ts`, `src/lib/embed.ts`, `src/lib/markdown.ts`), dropping
decorative homepage canvas (`src/components/home/relays.ts`) and frozen blog
diagram (`src/components/voice/sim.ts`) oracles (rejected: keeping oracles on
decorative and frozen diagram code).

Steps:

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

- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - fixes concrete `watchEmbed()` edge cases
- [/quest/m0/verify-dist-staging-and-worker.md](/quest/m0/verify-dist-staging-and-worker.md) - exercises `worker/index.ts` against built `dist/`
