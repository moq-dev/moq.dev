# [XS] Link A/V benchmark at bench.moq.dev from moq.dev

## Goal

`moq.dev` links to `https://bench.moq.dev/` (and `https://bench.moq.dev/llms.txt`
in `/llms.txt`) from the footer `MoQ` column, homepage `Docs`/evaluation strip,
A/V use-case `reading` lists (`/distribution`, `/conferencing`, `/contribution`,
`/robotics`), and `/llms.txt` using neutral, number-free copy attributing the
monthly A/V benchmark to the MoQ project, while keeping published blog posts
frozen per `VISION.md`.

Non-goals: adding a sixth top-level header navigation item, quoting monthly
numbers or claiming a transport winner, editing published blog posts (frozen
snapshots per `VISION.md`), or duplicating benchmark charts or pipelines here.

## Plan

`https://bench.moq.dev/` is already live from
[moq-dev/bench#241](https://github.com/moq-dev/bench/pull/241) (`5167ea66`,
merged 2026-12-30), with `/latest.json`, `/latest/summary.json`, `/llms.txt`,
and HTTP 206 MP4 comparisons verified live; the upstream monthly workflow retains
the prior verified run on failure, so this quest is unblocked immediately.

Settled decisions:

- Decided 2026-12-29 (maintainer, [#459](https://github.com/moq-dev/moq.dev/issues/459)):
  ✅ link `https://bench.moq.dev/` from the footer `MoQ` column, homepage
  `Docs`/evaluation strip, A/V use-case `reading` lists (`distribution`,
  `conferencing`, `contribution`, `robotics`), and `/llms.txt` (rejected: adding
  a sixth top-level header nav item; linking only from use-case reading lists
  and `/llms.txt`).
- Decided 2026-12-29 (triage): ✅ split `#459` into this unblocked `[XS]` link
  quest and [/quest/m2/bench-av-promote.md](/quest/m2/bench-av-promote.md)
  (which owns `## Closes` for `#459`), mirroring `#426` / `#427` / `#432`
  (rejected: blocking the on-site links on maintainer promotion).

Steps:

- Use `https://bench.moq.dev/` (with trailing slash) and neutral, number-free
  copy attributing the monthly A/V benchmark to the MoQ project without claiming
  a winner.
- `src/layouts/global.astro:276-284` — add `Benchmarks` →
  `https://bench.moq.dev/` in the footer `MoQ` column (leave the five-item top
  header `nav` at `src/layouts/global.astro:52-58` untouched).
- `src/pages/index.astro:87-93` — add
  `{ title: "A/V transport benchmarks", href: "https://bench.moq.dev/" }` to
  `evaluation` (homepage `Docs` strip).
- `src/pages/distribution.astro:73-80`, `src/pages/conferencing.astro:81-85`,
  `src/pages/contribution.astro:80-85`, and `src/pages/robotics.astro:82-86` —
  add `{ title: "A/V benchmark run by the MoQ project", href: "https://bench.moq.dev/" }`
  to each `reading` list (mirroring `src/pages/ai.astro:84` from `#432`).
- `src/pages/llms.txt.ts:29-40` — add
  `- [bench.moq.dev](https://bench.moq.dev/llms.txt): Monthly head-to-head A/V and Voice AI transport benchmarks run by the MoQ project, with raw receipts and its own llms.txt.`
  under `## Docs` (confirm `src/lib/pages.test.ts:45-65` still passes).
- Leave all published blog posts untouched per `VISION.md`.
- Verify layout and link wrapping on desktop and mobile in
  `NO_OPEN=1 just dev --port 0` and run `just ci`.

## Related

- [#459](https://github.com/moq-dev/moq.dev/issues/459) - source issue (closed by `/quest/m2/bench-av-promote.md`)
- [/quest/m2/bench-av-promote.md](/quest/m2/bench-av-promote.md) - maintainer try-and-promote follow-up
- [moq-dev/bench#241](https://github.com/moq-dev/bench/pull/241) - upstream A/V benchmark publication
