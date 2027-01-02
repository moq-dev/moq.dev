# [M] Adopt quest.toml path-scoped, cached tasks for just ci and the merge queue

## Goal

`quest.toml` declares `moq.dev`'s CI tasks with accurate `paths`/`inputs`, `task_cache = "public"`, and `ci = false`, and both `just ci` and `.github/workflows/queue-build.yml` run through `quest test --tier gate`. Quest/docs-only PRs run only `quest-check` (~0.4s / 0.5 CPU-s instead of full build + Chromium + Wrangler), Worker-only or script-only PRs skip unrelated suites, and unchanged task passes reuse local and public remote cache hits across workstations and `public-linux-arm64` merge-queue runners.

Non-goals: adding a `nightly` or `release-gate` workflow (worst-case `moq.dev` `just ci` is ~10–15s, 40× under the 10-minute merge ceiling, and `deploy.yml` already runs `external-links` asynchronously post-promotion), changing `AGENTS.md`'s documented `just ci` entrypoint, or migrating to Bun 1.5 ([/quest/m2/bun-1-5.md](/quest/m2/bun-1-5.md)).

## Plan

Measured motivation from 14d ClickHouse telemetry and git history:

- 17 of the last 60 commits (**28%**) touched only `quest/`, docs (`AGENTS.md`, `VISION.md`, `README.md`), or `tools/`, yet every one ran the full monolithic `just ci` locally (301 runs, 1.64 CPU-hrs, 3.1 hrs in `quest gate` waits) and on `Queue / Check` (119 runs).
- Because `quest.toml` currently declares only `[repo] decisions = "orchestrator"`, neither path selection nor `task_cache = "public"` operates, forcing `public-linux-arm64` queue runners to re-execute every check already passed locally.

Decided 2027-01-02 (orchestrator, `/quest-plan` via adversarial advice): ✅ migrate `just ci` and `queue-build.yml` to `quest.toml` + `quest test` with `task_cache = "public"` and `ci = false` after [/quest/m0/cut-ci-build-and-smoke-waste.md](/quest/m0/cut-ci-build-and-smoke-waste.md) lands the single-build graph, and keep all fast checks in the `gate` tier with no separate `release-gate`/`nightly` workflow (rejected: wiring the duplicate staging build into `quest.toml` only to rip it out; pushing a 4.5s Chromium smoke suite or <1s protocol proofs to an async nightly workflow).

Steps:

1. **Declare `[repo]`, `[setup.*]`, and `[tests.*]` in `quest.toml`**:
   - Under `[repo]`, keep `decisions = "orchestrator"` and add:
     - `task_cache = "public"` (matching `moq-dev/moq`, `moq-dev/kodecs`, and `kixel-ai/quest`: only hosts provisioned with Kixel Quest's cache write token — trusted maintainer workstations and self-hosted runners — can publish passes; unreviewed PRs/forks never write to the cache or run on self-hosted runners; every cached task must declare its complete inputs and keep `quest-check` at `cache = false`)
     - `ci = false` (so local workstations and CI runners produce identical cache digests; verify no task branches on `CI` or `GITHUB_ACTIONS`)
     - `invalidate_all = ["bunfig.toml", "justfile"]` (adjust to only files genuinely read by every task)
     - `shell = ["flake.nix", "flake.lock"]` (if any extra files are read by `flake.nix`, include them)
   - Setup steps (`[setup.*]` — never cached; run only when a selected downstream test misses cache):
     - `[setup.install]`: `inputs = ["package.json", "bun.lock"]` (plus `"demos"`, `".gitmodules"` if [/quest/m0/drop-demos-submodule.md](/quest/m0/drop-demos-submodule.md) has not landed yet), `run = "bun install --frozen-lockfile"`.
     - `[setup.install-worker]`: `inputs = ["worker/package.json", "worker/bun.lock"]`, `run = "just install-worker"`.
     - `[setup.build-live]`: `after = ["install"]`, `inputs` covering every file that reaches `dist/` (`src/`, `public/`, `astro.config.ts`, `tsconfig.json`, `.env.live`, `scripts/check-og.ts`, `scripts/headers.ts`, `scripts/markdown-worker.ts`, plus `demos/` if still present), `run = "just build live"`.
   - Fast-phase gate tasks (`tier = "gate"`, `phase = "fast"`):
     - `[tests.quest-check]`: `cache = false` (host-installed `quest` binary), `run = "quest check"`, no `paths` so any change runs it (0.35s).
     - `[tests.lint]`: `after = ["install"]`, `paths` matching Biome-checked files (`src/`, `scripts/`, `worker/`, `tools/`, `astro.config.ts`, `biome.json`, `package.json`, `tsconfig.json`, `wrangler.jsonc`, `.github/`), `run = "just _lint"`.
     - `[tests.types]`: `after = ["install"]`, `paths = ["src/", "scripts/", "worker/", "astro.config.ts", "tsconfig.json", "package.json", "bun.lock"]` (plus `demos/` if present), `run = "just _types"`.
     - `[tests.bun-pin]`: `paths = ["package.json", "flake.nix", "flake.lock"]`, `run` comparing `package.json`'s `packageManager` directly against `bun --version` inside the flake dev shell (dropping the `GITHUB_ACTIONS` branch and `nix eval` in `just _bun-pin` so local and CI keys match with `ci = false`).
   - Main-phase gate tasks (`tier = "gate"`):
     - `[tests.test-site]`: `after = ["install"]`, runs `bun test src/ worker/` (~0.8s), `paths = ["src/", "worker/", "public/", "wrangler.jsonc", "package.json", "bun.lock"]` (plus `demos/`, `.gitmodules`, `.env.*`).
     - `[tests.test-scripts]`: `after = ["install"]`, runs `bun test scripts/` (~3.5s), `paths = ["scripts/", ".github/workflows/deploy.yml", "public/_redirects", "src/lib/og/", "src/lib/robots.ts", "src/lib/site.ts", "src/assets/fonts/", "package.json", "bun.lock"]`.
     - `[tests.check-pages]`: `after = ["build-live"]`, `paths = ["scripts/check-pages.ts", "scripts/check-links.ts", "scripts/check-external-links.ts", "src/pages/", "public/_redirects"]` (inherits `build-live`'s `inputs` via `after`), `run = "bun scripts/check-pages.ts live dist"`.
     - `[tests.worker]`: `after = ["build-live", "install-worker"]`, `paths = ["worker/", "wrangler.jsonc", "public/_redirects", "public/_headers", "src/lib/robots.ts", "src/lib/site.ts"]` (inherits `build-live` and `install-worker` `inputs`), runs `wrangler deploy --env live --dry-run` followed by `node worker/check-dist.mjs` (serialized with `&&` so broken Worker imports fail fast before `unstable_dev` starts).
     - `[tests.smoke]`: `dev_shell = "browser"`, `after = ["build-live"]`, `paths = ["scripts/smoke.ts"]` (inherits `build-live` `inputs` and hashes `devShells.<system>.browser` automatically so Chromium/Playwright bumps in `flake.lock` invalidate cache without shelling into a nested `nix develop .#browser`), `run = "bun scripts/smoke.ts"`.
   - Audit every task's `paths`/`inputs`/`exclude` carefully against `quest test --explain-key <task> --all` and ensure no task writes into paths read by concurrent sibling tasks (e.g. `worker` writes dry-run output to a private temp dir, never colliding with `dist/`).

2. **Wire `just ci` and `.github/workflows/queue-build.yml` to `quest test` (transition-safe)**:
   - Update `just ci` to delegate to `quest test --tier gate "$@"` (accepting passthrough flags like `just ci --all` or `just ci --no-cache`) while keeping `just check`, `just test`, `just build`, and `just smoke` working interactively.
   - **Transition safety for `queue.yml` calling `queue-build.yml@main`**: `.github/workflows/queue.yml` invokes `queue-build.yml@main`, so the implementing PR itself runs through `main`'s existing workflow (`fetch-depth: 2` + `nix develop --command just ci` with no `origin/main` ref and no `--base`). Make `just ci` check whether `quest changed --offline --merge-base` succeeds when neither `--all` nor `--base` is passed, and fall back cleanly to `quest test --tier gate --all "$@"` when no merge base exists (e.g., shallow depth-2 CI checkouts). That lets this PR land cleanly under the old workflow while keeping local diff-based selection intact.
   - Update `.github/workflows/queue-build.yml` (takes effect on the next PR after merge):
     - Check out with `fetch-depth: 0` (or fetch `origin/main` so `origin/main` and the candidate share a merge base).
     - Run `QUEST_GATE_PRIORITY=1 nix develop --command quest test --tier gate --base origin/main --fail-fast --no-phases` (keeping the exact job name `Check` inside `Queue` so the `Queue / Check` required status check name in the `Quest land` ruleset is unchanged).
     - Keep `just _bun-pin` aligned with the simplified `bun --version` check inside Nix.

3. **Verify selection, caching, and fail-closed fault injection**:
   - Verify with `quest test --tier gate --json` that:
     - A `quest/`-only diff selects ONLY `quest-check` (0 Astro builds, 0 Chromium, 0 Wrangler).
     - A `worker/index.ts`-only diff selects `quest-check`, `lint`, `types`, `test-site`, `worker` (and `setup.build-live` for `dist/`), skipping `smoke` and `test-scripts`.
     - A `scripts/superseded.ts`-only diff selects `quest-check`, `lint`, `types`, `test-scripts`, skipping `build-live`, `worker`, and `smoke`.
     - A `src/` edit selects all site/worker/smoke tasks, and re-running `just ci` hits local cache cleanly (`cached (hit)` for every cacheable task).
   - Inject a real failure into a `worker/` file and a `src/` file and confirm `quest test --tier gate` catches each (never silently skipped or falsely cached), then revert.
   - Run `just ci --all --no-cache` cleanly before opening/readying the PR.

## Required

- [/quest/m0/cut-ci-build-and-smoke-waste.md](/quest/m0/cut-ci-build-and-smoke-waste.md) - simplifies `_pages` to a single `live` build and decouples `worker/check-dist.mjs` from `.tmp/dist-staging` so `quest.toml` wires the final graph directly

## Related

- [/quest/m0/drop-demos-submodule.md](/quest/m0/drop-demos-submodule.md) - removes `demos/` and `submodules: true` from `queue-build.yml`
- [/quest/m2/bun-1-5.md](/quest/m2/bun-1-5.md) - later replaces `tsc` with `bun check` in the `types` task
