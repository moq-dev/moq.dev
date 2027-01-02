# [XS] Skip staging deploys on Nix-, CI-, and test-harness-only pushes

## Goal

Pushes to `main` or `release` that touch only Nix flake files, CI/Dependabot workflows, `quest.toml`, linter/test config, or CI-only test harnesses (`scripts/smoke.ts`, `worker/check-dist.mjs`, `worker/ci.env`) skip `.github/workflows/deploy.yml` instead of burning a full `ubuntu-latest` staging build, Cloudflare Worker upload, preview/public smoke, and `external-links` job.

Non-goals: adding glob patterns that violate `scripts/superseded.ts`'s exact-path / `directory/**` invariant, ignoring `tsconfig.json` (which Astro/Vite read during `astro build` for `jsxImportSource` and `@/*` path aliases), or dropping `submodules: true` ([/quest/m0/drop-demos-submodule.md](/quest/m0/drop-demos-submodule.md)).

## Plan

Measured motivation from 14d ClickHouse telemetry:

- `.github/workflows/deploy.yml` consumed **239.6 GitHub Actions minutes** over 14 days (118 runs, **76% of all `moq.dev` GH Actions minutes**).
- Weekly Dependabot `nix` bumps (`flake.lock`), CI/workflow edits (`.github/workflows/queue*.yml`, `.github/workflows/alert.yml`), `quest.toml` updates, and local smoke/Worker test-harness PRs (`#524`, `#528`) currently trigger full staging deploys even though `deploy.yml` runs on `ubuntu-latest` with `setup-bun` and never reads any of those files.

Decided 2027-01-02 (orchestrator, `/quest-plan` via adversarial advice): ✅ expand `deploy.yml` `paths-ignore` using exact paths only for verified non-deploy files, explicitly keeping `tsconfig.json` deployable because Astro/Vite read its `jsxImportSource` and `paths` during builds (rejected: ignoring `tsconfig.json`; adding `**/*.test.ts` globs that break `scripts/superseded.ts`'s exact-path/`directory/**` contract).

Steps:

1. In `.github/workflows/deploy.yml`, add these exact paths to `on.push.paths-ignore` (every one is exact, with no wildcards or braces):
   - `flake.nix`
   - `flake.lock`
   - `quest.toml`
   - `biome.json`
   - `bunfig.toml` (currently `[test]`-only; note in a comment that adding `[install]` config later requires removing it from `paths-ignore`)
   - `scripts/smoke.ts`
   - `worker/check-dist.mjs`
   - `worker/ci.env`
   - `.github/dependabot.yml`
   - `.github/workflows/queue.yml`
   - `.github/workflows/queue-build.yml`
   - `.github/workflows/alert.yml`
   - Keep `tsconfig.json`, `justfile`, `package.json`, `bun.lock`, `worker/package.json`, `worker/bun.lock`, `wrangler.jsonc`, `.github/workflows/deploy.yml`, and `scripts/{check-og,headers,markdown-worker,deploy-smoke,superseded,check-external-links,check-links,check-pages}.ts` deployable (NOT ignored).
2. Update `scripts/superseded.test.ts`:
   - Move `quest.toml` (and add representative new entries such as `flake.lock`, `scripts/smoke.ts`, `worker/check-dist.mjs`, `.github/workflows/queue-build.yml`) into the non-deployable assertions, and assert `tsconfig.json` remains deployable.
   - Confirm the `< 150` tracked ignored-file ceiling test in `scripts/superseded.test.ts` still passes with wide margin.
3. Verify:
   - Run `bun test scripts/superseded.test.ts` and `just ci` cleanly.

## Related

- [/quest/m0/drop-demos-submodule.md](/quest/m0/drop-demos-submodule.md) - removes `submodules: true` from `deploy.yml`
- [/quest/m0/quest-toml-task-ci.md](/quest/m0/quest-toml-task-ci.md) - edits `quest.toml` and `.github/workflows/queue-build.yml`, which will stop triggering redundant staging deploys once this lands
