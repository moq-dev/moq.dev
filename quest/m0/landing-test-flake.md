# [S] Eliminate dev-server timeout flake in landing.test.ts

## Goal

`src/lib/landing.test.ts` checks the rendered landing page (`/`) and `/huh`
without starting an Astro dev server per test run, so `bun test` no longer
flakes with 30 s timeouts or `ECONNRESET` under host load or cold Vite caches.

Non-goals: weakening the existing assertions on `/` or `/huh`, raising test
timeouts, or adding retries.

## Plan

Culprit PR: [moq-dev/moq.dev#222](https://github.com/moq-dev/moq.dev/pull/222)
introduced `dev()` in `src/lib/landing.test.ts` (later extended with `/huh` in
[moq-dev/moq.dev#300](https://github.com/moq-dev/moq.dev/pull/300) and
[#304](https://github.com/moq-dev/moq.dev/pull/304)).

Under load or on a fresh merge, the first request to `dev()` pays cold Vite/Astro
compilation (and possible dep re-optimization restarts) inside the 30 s per-test
budget, producing `ECONNRESET` and timeouts (seen on PR #323 and in 4 of 8 runs
under load on PR #325).

Steps:

- Reproduce the cold-start cost deterministically by pinning the test process to
  one CPU allowed by the environment's cpuset (`taskset -c <cpu>`) after
  clearing `node_modules/.vite`, and log Astro at `info` level if needed to
  check whether Vite dep re-optimization also restarts the server.
- Replace the live `dev()` server in `src/lib/landing.test.ts` with a
  non-dev-server render path:
  - Prefer Astro's Container API (`astro/container`) via Vite SSR
    (`optimizeDeps.noDiscovery`) if it renders `src/pages/index.astro` and
    `/huh` (including SolidJS islands and Tailwind/assets) cleanly under
    `bun test` without a dev-server lifecycle or dep re-optimization restarts;
    accept this path only if it passes the single-core cold-cache repro within
    the existing timeout.
  - Otherwise, validate the rendered HTML from an Astro build (`dist/`),
    accounting for the test-before-build order in `justfile` (`ci: check test`)
    and `.github/workflows/pr.yml` (either run the built-HTML check after the
    build, or build as part of the check) and noting that `/huh` lives in
    `astro.config.ts`'s `UNRELEASED` map until
    [moq-dev/moq.dev#325](https://github.com/moq-dev/moq.dev/pull/325) moves it
    into `src/pages/huh.astro` (so a `dist/`-based check must cover `/huh` too).
- Verify the assertions fail on a deliberately broken variant (e.g., dropping a
  space in the standards paragraph or a `/huh` diagram label), and run
  `src/lib/landing.test.ts` repeatedly under single-core pinning and cold cache
  plus full `just ci`.

## Closes

- [#335](https://github.com/moq-dev/moq.dev/issues/335)
