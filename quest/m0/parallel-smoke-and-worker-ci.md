# [M] Parallelize smoke and Worker CI and drop CI crutches

## Goal

Push the `just ci` critical path (`scripts/smoke.ts`, `worker/check-dist.mjs`, and `justfile` `_pages` / `_bun-pin`) toward its hardware parallelism floor (~5–6s local on 24 cores, down from ~18–21s local and 32–44s on the ARM64 queue runner) while increasing mechanical coverage by deleting two CI shortcuts:

- Delete the fragile git-diff skip workaround around `wrangler deploy --dry-run` in `justfile` and run Worker bundling validation unconditionally on every `just ci` run.
- Delete the `.tmp/bun-version.stamp` cache crutch in `justfile`'s `_bun-pin` and evaluate the flake's pinned Bun version directly without copying the repo into a Nix build sandbox.
- Parallelize `scripts/smoke.ts` across isolated browser contexts with longest-first scheduling, eliminating the 50ms polling loop in `/blog/2027` and synchronous `readFileSync` per static request.
- Parallelize `worker/check-dist.mjs` across `live` and `staging` and across in-flight HTTP checks, and overlap Worker verification with `_smoke` in `justfile` `_pages`.

Non-goals: removing the temporary `window.addEventListener("unload", ...)` shim in `scripts/smoke.ts` (tracked in `/quest/m0/drop-smoke-workarounds.md`), changing `astro.config.ts` or `bun test` (tracked in `/quest/m0/fast-build-and-unit-tests.md`), or weakening any browser smoke, Worker, or Bun-pin assertion.

## Plan

Decided 2027-01-01 (maintainer, `/quest-plan`): ✅ split the root-cause & physics-limits audit into parallel `m0` quests covering (1) the `just ci` / build / smoke / Worker pipeline and (2) the 60fps homepage/blog canvas hot paths, excluding cold `tools/drawn/trace.ts` and `src/stats.ts` (rejected: CI-only scope; canvas-only scope; optimizing rare manual tools or moving stats behind a paid Worker).

Baseline measurements (24-core x86_64 host, 2027-01-01):
- `just ci` critical path: ~18–21s (`build live` 4.7s -> `check-pages live` 0.27s -> `_smoke` 8.6s solo / 12.3s under load -> `install-worker` 0.1s -> `wrangler dry-run` 1.08s -> `worker/check-dist.mjs` 2.88s).
- `scripts/smoke.ts` runs all 36 `viewport × path` checks serially in one Chromium tab; single-page hardware floor is Chromium launch (~0.5s) + slowest single page `/blog/webrtc-is-still-the-problem` (~0.9s) ≈ **1.4–2.0s**.
- `_bun-pin` spends **2.08s** in `nix build --no-link .#checks.$system.bun-version` (hidden behind `.tmp/bun-version.stamp`), whereas reading the flake's `pkgs.bun.version` via `nix eval` takes **~115–160ms**.

Measurement protocol (`quest context perf`): run ≥5 alternating A/B trials via `quest gate` for `just _smoke`, `node worker/check-dist.mjs`, `just _bun-pin`, and full `just ci`, reporting median and range, and keep only measured wins.

Steps:

1. **Parallelize `scripts/smoke.ts`**:
   - Run the 36 `viewport × path` checks through a bounded worker pool sized from `availableParallelism()` (tuning concurrency empirically on A/B trials so Chromium renderer processes saturate cores without thrashing).
   - Give every job its own `browser.newContext({ viewport })` (closed in `finally`) so `localStorage` motion state, `emulateMedia({ reducedMotion })`, and route handlers stay strictly isolated between concurrent pages.
   - Sort jobs longest-first (LPT scheduling: `/blog/webrtc-is-still-the-problem`, `/blog/rind`, `/blog/2027`, `/`, `/huh`, then remaining pages) so heavy pages start immediately instead of creating a straggler tail.
   - Replace `frame.waitForFunction(..., { polling: 50 })` in `/blog/2027` with an event-driven promise resolved directly from the stand-in iframe's `message` listener (no 50ms polling interval), racing a bounded deadline so a missing postMessage still times out and falls through to the existing `heard [...], not [...]` diagnostic failure.
   - Serve static files in the local `Bun.serve` handler via `Bun.file(file)` instead of `readFileSync(file)` on every HTTP request, keeping exact path-traversal checks and MIME headers.
   - Keep the `"unload"` Permissions Policy filter untouched until `/quest/m0/drop-smoke-workarounds.md` lands.
   - Verify fail-closed behavior by injecting a fault (console error, leaked rAF after motion pause, or transport opened on `/`) and confirming `just _smoke` fails loudly.

2. **Parallelize `worker/check-dist.mjs`**:
   - Run `check("live", "dist")` and `check("staging", ".tmp/dist-staging")` concurrently via `Promise.all` (each `unstable_dev` instance already binds an ephemeral port with `persist: false`).
   - Run per-page HTML/Markdown checks (90 requests per env) and static asset checks with bounded in-flight concurrency instead of serial `await` loops, preserving every assertion (`Content-Type`, `Vary: Accept`, `Link`, `X-Robots-Tag`, `Cache-Control`, body equality, 404 handling, Go vanity imports, `/voice/token`, and `live === staging` page-list parity).

3. **Rewire `justfile` `_pages` and delete both CI crutches**:
   - In `_pages`: run `just install-worker` alongside `build live` + `check-pages live` and `build staging` + `check-pages staging`. As soon as both builds finish, run `_smoke` in parallel with the ordered Worker chain (`wrangler deploy --env live --dry-run` first, then `worker/check-dist.mjs` only after bundling succeeds) — preserving `justfile`'s deliberate ordering so a broken Worker import fails fast in the dry run instead of hanging `unstable_dev`, while still overlapping Worker verification with `_smoke`.
   - Delete the `git merge-base` / `git diff --quiet -- worker/ wrangler.jsonc ...` skip workaround around `wrangler deploy --dry-run` so Worker bundling and `wrangler.jsonc` validation run unconditionally on every `just ci` run.
   - In `_bun-pin`: delete the `.tmp/bun-version.stamp` cache crutch and the 2.1s `nix build --no-link` call. Evaluate the flake's pinned `pkgs.bun.version` directly via `nix eval` (e.g. from `devShells.$system.browser`'s `bun` package or a dedicated `bun-version` string attribute in `flake.nix`, ~115–160ms without copying the repo into the Nix store) and compare against `package.json`'s `packageManager` field directly in bash — verifying flake-to-`package.json` parity without any `.tmp` stamp state (while CI continues verifying `bun --version` against `packageManager`). Verify by temporarily editing `packageManager` to a mismatched version and confirming `just _bun-pin` fails.
   - Update stale references in `/quest/m2/bun-1-5.md` (which mentions building the flake's `bun-version` check) and `/quest/m2/drop-demos-submodule.md` (which mentions removing `demos` from `justfile`'s Worker diff triggers) to match the cleaned-up `justfile`.

4. **Verify**:
   - Run ≥5 alternating A/B `quest gate` trials comparing baseline vs updated `just ci` and individual stages; confirm no flakes under parallel execution and that every injected fault fails loudly.
   - Run `just ci` cleanly before opening the PR.

## Related

- [/quest/m0/drop-smoke-workarounds.md](/quest/m0/drop-smoke-workarounds.md) - removes the remaining `"unload"` filter in `scripts/smoke.ts` once `@moq/net >= 0.22.4` publishes
- [/quest/m0/fast-build-and-unit-tests.md](/quest/m0/fast-build-and-unit-tests.md) - speeds up `astro build` and `bun test` so the entire `just ci` pipeline converges toward ~5–6s
