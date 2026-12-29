# [S] Early-exit superseded pushes and cache Bun installs in deploy.yml

## Goal

`.github/workflows/deploy.yml` skips superseded pushes to `main` or `release` in ~2 seconds before checking out the repository, installing toolchains, or building Astro (eliminating 60–250s of wasted GitHub-hosted runner time per superseded push during merge bursts), and caches `~/.bun/install/cache` via `actions/cache` keyed on `bun.lock` if measured faster than uncached registry installs.

Non-goals: changing `concurrency: { group: deploy-${{ github.ref_name }}, cancel-in-progress: false, queue: max }` (in-progress Cloudflare uploads must still never be cancelled mid-upload, and pending pushes must not be evicted out of order), or removing Nix from `deploy.yml` (tracked separately in `/quest/m2/drop-moq-submodule.md`).

## Plan

Decided (agent, internal CI optimization): keep the existing serialized `deploy-<branch>` concurrency group and pre-upload tip guard, add an early `tip` check before `actions/checkout@v7` that only short-circuits when the compare API confirms `$tip` is strictly ahead of `$GITHUB_SHA` (avoiding eventual-consistency false skips on fresh pushes), and cache `~/.bun/install/cache` explicitly via `actions/cache` (not `setup-bun`'s `no-cache` toggle, which only caches the Bun binary) subject to a before/after timing check.

Steps:

- Add an `early-tip` step as the first step in `.github/workflows/deploy.yml` (before `actions/checkout@v7`) that queries `gh api "repos/$GITHUB_REPOSITORY/branches/$GITHUB_REF_NAME" --jq .commit.sha` using `GH_TOKEN: ${{ github.token }}`. When `$tip != $GITHUB_SHA`, confirm with `gh api "repos/$GITHUB_REPOSITORY/compare/$GITHUB_SHA...$tip" --jq .status` that the status is `ahead` before marking `superseded=true` and logging a `::notice::`; if `$tip = $GITHUB_SHA` or the compare API does not confirm `ahead` (e.g. brief branch-ref lag right after a push to `release`), continue normally and let the existing pre-upload `tip` check decide.
- Gate `actions/checkout@v7`, toolchain setup, `bun install --frozen-lockfile`, `just build "$MODE"`, the pre-upload `tip` step, and `just deploy-upload "$MODE"` on `steps.early-tip.outputs.superseded != 'true'`. Keep the second `tip` check right before `just deploy-upload` so a newer push landing mid-build still prevents a rollback upload.
- Add an explicit `actions/cache` step (SHA-pinned) for `~/.bun/install/cache` keyed on `${{ runner.os }}-bun-${{ hashFiles('bun.lock') }}` with a `${{ runner.os }}-bun-` restore prefix (leaving `no-cache: true` on `oven-sh/setup-bun@v2`, since that flag only governs the Bun binary download, not `~/.bun/install/cache`). Measure before/after `bun install` + cache restore/save durations in real `deploy` runs; if restoring/saving the cache is not faster than downloading after `/quest/m2/drop-moq-submodule.md` and `/quest/m2/isolate-wrangler-from-devdeps.md` shrink `node_modules`, drop the `actions/cache` step and keep the early-exit win alone.
- Verify:
  - Run `actionlint` and `zizmor` on `.github/workflows/deploy.yml` and run `just ci` locally.
  - After landing to `main`, record before/after `bun install` + cache timings on `deploy` runs and confirm clean staging upload (and that a superseded push exits before checkout).

## Related

- `/quest/m2/drop-moq-submodule.md` - also updates `.github/workflows/deploy.yml` to remove Nix and the `moq` submodule checkout
- `/quest/m2/isolate-wrangler-from-devdeps.md` - updates how `deploy.yml` installs and invokes `wrangler`
