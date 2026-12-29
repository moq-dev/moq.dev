# moq.dev questline

## Goal

Keep the living work on moq.dev organized as visible,
versioned quests, grouped into milestones ordered by priority.

## Plan

This tree tracks only the thin presentation layer for `moq.dev`: the blog and
thin demo mounts.

- Protocol, player, publisher, and new interactive lab work belongs in
  [moq-dev/moq](https://github.com/moq-dev/moq/tree/main/quest) and arrives here
  through published `@moq/*` packages from npm.
- Interactive demos (`boy`, `carla`, `world`, `voice`) and the standalone
  `moq.pub`/`moq.watch` sites belong in
  [moq-dev/demos](https://github.com/moq-dev/demos) and arrive here as a `demos`
  submodule bump.
- Reference docs live on `doc.moq.dev`, benchmarks live upstream
  ([moq-dev/bench](https://github.com/moq-dev/bench) / `bench.moq.dev` and
  `moq-dev/moq`'s `bench/`), and package/release-distribution Workers belong in
  a dedicated infra repo ([moq-dev/moq#14623](https://github.com/moq-dev/moq/issues/14623),
  reversing the 2026-12-11 `adopt-moq-infra` plan on 2026-12-27).
- Do not plan new synthetic network simulators, mirrored API documentation,
  duplicate benchmark data pipelines, or release-distribution Workers here
  (existing `/huh` diagrams and `worker/vanity.ts` stay here).
- A draft blog post stays a draft PR, which already holds its scope, until it is
  scheduled.
