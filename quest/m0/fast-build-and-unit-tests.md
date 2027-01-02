# [S] Push Astro build, Markdown generation, and bun test to hardware limits

## Goal

Eliminate artificial concurrency caps, serial HTML→Markdown conversion, blocking/serial git-subprocess test suites, and real wall-clock `Bun.sleep` test waits so `just build` drops toward its Vite bundling floor and `just test` drops from ~4.00s toward ~1.8–2.0s (the measured floor of the remaining 25 test files) with byte-identical `dist/` output and zero skipped or relaxed assertions.

Non-goals: caching build outputs across runs, skipping tests, modifying `justfile` / `scripts/smoke.ts` / `worker/check-dist.mjs` (tracked in `/quest/m0/parallel-smoke-and-worker-ci.md`), or weakening any convergence, redirect, or Markdown check.

## Plan

Decided 2027-01-01 (maintainer, `/quest-plan`): ✅ split the root-cause & physics-limits audit into parallel `m0` quests covering the `just ci` / build / smoke / Worker pipeline and 60fps canvas hot paths, keeping file ownership disjoint so quests run in parallel (rejected: combining everything into one `[L]` quest; caching build artifacts instead of making builds fast).

Baseline measurements (24-core x86_64 host, 2027-01-01):
- `just build live`: **4.71s** cold / **3.46s** warm staging (`astro build` 2.52–3.60s: Vite client 0.88–1.28s, Vite SSR 0.45–0.62s, static routes + 45 Takumi OG PNGs 0.56–0.79s under hardcoded `build.concurrency: Math.min(availableParallelism(), 4)`, and serial `astro:build:done` HTML→Markdown conversion **0.51–0.71s** across 45 pages).
- `just test`: **4.00s** across 288 tests (`scripts/superseded.test.ts` **1.78s** across 6 serial local Git repo suites; `scripts/deploy-smoke.test.ts` **0.65s** dominated by real `Bun.sleep` convergence timers).

Measurement protocol (`quest context perf`): run ≥5 alternating A/B trials via `quest gate` for `just build live` and `just test`, reporting median and range, and keep only measured gains.

Steps:

1. **Benchmark `astro:build:done` parallelism and `build.concurrency` in `astro.config.ts`**:
   - Note that `markdown()` (`src/lib/markdown.ts:16`) is synchronous CPU work, so `Promise.all` alone in `astro:build:done` overlaps only HTML reads and `.md` writes. Benchmark both (a) async `Promise.all` file I/O overlap and (b) offloading HTML→Markdown conversion across a small Bun `Worker` pool (bounded by `availableParallelism()`) while assembling `llms-full.txt` in deterministic page order (`/` first, then non-blog pages in original order). Keep only the approach that measurably beats baseline on ≥5 alternating A/B trials with byte-for-byte identical `dist/` output (`diff -rq` against baseline `dist/`, including every `.html`, `.md`, `.png`, and `llms-full.txt`).
   - Benchmark removing the hardcoded `Math.min(availableParallelism(), 4)` cap on `build.concurrency` (testing `availableParallelism()`, `8`, `16`, and whether `UV_THREADPOOL_SIZE` affects `@takumi-rs/core` under Bun) on ≥5 A/B trials, and keep only the measured winner.
   - Profile `scripts/check-pages.ts` (~215–268ms); only optimize if a clean concurrency win yields a measurable improvement.

2. **Convert `scripts/superseded.ts` & `scripts/superseded.test.ts` to async `Bun.spawn` and parallelize (`1.78s` serial)**:
   - First convert all three blocking `Bun.spawnSync` call sites — production `git()` in `scripts/superseded.ts:56`, the test helper `git()` in `scripts/superseded.test.ts:80`, and the CLI runner in `scripts/superseded.test.ts:195` — to async `Bun.spawn` so concurrent tests do not block the single JS thread.
   - Scope each test's temporary Git repository cleanup to its own `try/finally` (replacing the shared module-level `directories` array + `afterEach` hook so concurrent tests never delete each other's temp directories).
   - Run the 6 independent Git integration tests concurrently via `test.concurrent` so local `git init`/`commit`/`fetch`/`diff` subprocesses genuinely fan out across CPU cores.

3. **Replace real wall-clock sleeps and timing assertions in `scripts/deploy-smoke.ts` & `scripts/deploy-smoke.test.ts` (`0.65s` real sleeps)**:
   - Add an optional injectable clock (`now?: () => number`, `sleep?: (ms: number) => Promise<void>`) to `SmokeOptions` in `scripts/deploy-smoke.ts` (defaulting to `Date.now` and `Bun.sleep` in production; not exposed as CLI flags).
   - Update `scripts/deploy-smoke.test.ts` convergence, budget-exhaustion, and `"single-shot mode does not retry"` tests to use virtual time (asserting the injected `sleep` was never called in `"single-shot mode does not retry"` instead of a fragile `< 100ms` wall-clock check that can flake under concurrency), and scope server/temp-dir cleanup per test so independent tests can run with `test.concurrent`. Keep the real CLI subprocess test verifying exit code `1` and stderr retry reporting.

4. **Verify**:
   - Confirm `just test` drops from ~4.00s to ~1.8–2.0s (eliminating ~2.0–2.2s across `superseded.test.ts` and `deploy-smoke.test.ts`) with all 288+ tests passing across repeated runs (zero temp-dir or port-cleanup races).
   - Confirm `just build live` is measurably faster with byte-identical `dist/` output.
   - Run `just ci` cleanly before opening the PR.

## Related

- [/quest/m0/parallel-smoke-and-worker-ci.md](/quest/m0/parallel-smoke-and-worker-ci.md) - parallelizes `_smoke`, `worker/check-dist.mjs`, and `justfile` `_pages`/`_bun-pin`
