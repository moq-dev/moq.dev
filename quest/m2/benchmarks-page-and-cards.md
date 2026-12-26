# [M] Add data-backed congestion control and transport benchmark cards (/benchmarks)

## Goal

`moq.dev/benchmarks` presents interactive, data-backed MoQ congestion control
and bufferbloat benchmark cards built directly from the pinned
`moq/bench/cc-sim` scorecard in the `moq` submodule, each paired with a
collapsible `<details>Data` table, commit SHA, and reproduction command so both
engineers and coding agents can verify every number.

Non-goals: publishing unmeasured or hand-transcribed numbers without a
rerunnable refresh script, running live benchmarks inside Cloudflare Workers or
CI, or rebuilding `tools/rind/refresh.ts` / duplicating `kixel-ai/rind` crypto
datasets in `moq.dev`.

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ build a dedicated
`/benchmarks` page reusing the `src/components/rind/chart.tsx` `Figure` +
`<details>Data` table pattern with a `tools/bench/refresh.ts` importer reading
from the `moq` submodule (rejected: hardcoding benchmark numbers in prose on
`/`; hand-transcribing unscripted numbers; running benchmarks in CI).

Decided 2026-12-26 (W8-P7 prune & decide): ✅ keep `/blog/rind` frozen at its
Nov 2026 launch snapshot without rebuilding `tools/rind/refresh.ts` or
maintaining a separate `src/components/bench/data/rind.json` pipeline here, and
scope `/benchmarks` to `moq/bench/cc-sim` cards plus a plain link to
`https://github.com/kixel-ai/rind/blob/main/docs/benchmarks.md` for crypto
benchmarks (rejected: maintaining a second `rind` dataset and fixture test
suite in `moq.dev`; mutating `/blog/rind`'s historical launch charts in place).

Steps:

- Add `tools/bench/refresh.ts` to parse the committed scorecard from
  `moq/bench/cc-sim/README.md` (bufferbloat matrix, capacity step
  `4 → 1 → 4 Mbit/s`, app-limited ProbeRTT skip, and simulcast
  step-down/recovery including the CUBIC-coexistence control) along with the
  submodule commit SHA into `src/components/bench/data/cc-sim.json`, with a
  basic parser test in `bun test`.
- Reuse `src/components/rind/chart.tsx`'s `Figure` + `<details class="data">`
  table layout (parameterizing or bypassing `commit()` so `cc-sim` SHAs link to
  `moq-dev/moq` instead of `moq-dev/rind`, using `isStill()` from `@/lib/motion`
  for any animated controls, and dropping or self-hosting `chart.css`'s Google
  Fonts `@import` so `/benchmarks` makes no third-party font request) to build
  two interactive cards under `src/components/bench/`:
  1. **Bufferbloat matrix**: RTT (`20`/`40`/`100`/`200 ms`) and queue-depth
     (`1×`–`64× BDP`) selectors comparing `kuic KBR` against `kuic`/`noq`/`quinn`
     CUBIC, BBR3, and BBRv1 (p50/p95/p99 queueing delay, utilization, tail drops).
  2. **Capacity step & simulcast recovery**: interactive comparison of queue
     drain time, step-down time, native probe climb-back and overhead, and
     app-limited ProbeRTT skips—rendered strictly from the values parsed out of
     the pinned `moq/bench/cc-sim/README.md` scorecard (no hardcoded figures),
     transparently including the CUBIC-coexistence row, citing `just bench-cc`
     in `moq-dev/moq` and `bun tools/bench/refresh.ts` to reproduce and refresh.
- Update `tools/rind/README.md` with a one-line note that
  `src/components/rind/data/*.json` is a frozen Nov 2026 `/blog/rind` launch
  snapshot and `tools/rind/refresh.ts` is historical (not maintained for newer
  `kixel-ai/rind` schemas).
- Create `src/pages/benchmarks.astro` (with OG card registered in
  `tools/cards/cards.ts`, generated via `just og`, linked from `/` and
  `/huh#congestion`, and linking out to `https://github.com/kixel-ai/rind/blob/main/docs/benchmarks.md`
  for `rind` QUIC crypto benchmarks).
- Verify in `just dev` on desktop and mobile (including motion paused), confirm
  `dist/benchmarks.md` renders clean prose + complete Markdown data tables, and
  run `just ci`.
- Once the PR launches `/benchmarks`, file a follow-up GitHub issue asking the
  maintainer to try and promote it (per `quest guide` Creation).

## Required

- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - brings `moq/bench/cc-sim` into the `moq` submodule so `tools/bench/refresh.ts` reads a pinned revision in-tree

## Related

- [Add HTTP Link discovery, agent-skills index, /llms-full.txt, and clean .md output](/quest/m1/agent-markdown-and-llms-full.md) - ensures benchmark figures render cleanly in `.md`
