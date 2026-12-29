# [S] Fix Worker CI coverage, just ci process cleanup, and Dependabot churn

## Goal

`just ci` validates every Worker code or config change with a Wrangler dry run
using the branch's merge base, cleans up all background stage processes on
interrupt, caches local Bun-pin checks by `packageManager` rather than the
whole `package.json`, `wrangler.jsonc` has no dangling `$schema` path on fresh
checkouts, and `/worker` Dependabot updates run monthly instead of weekly.

Non-goals: moving Wrangler back into root `devDependencies`, adding Nix back
to `.github/workflows/deploy.yml`, or changing Worker runtime behavior.

## Plan

Decided 2026-12-29 (maintainer): ✅ keep `worker/package.json` and
`worker/bun.lock` (preserving Nix-free ~47s deploys from
[#437](https://github.com/moq-dev/moq.dev/pull/437)), fix `just ci` to dry-run
on `worker/**` and `wrangler.jsonc` using `merge-base`, fix the broken
`$schema` path, and reduce `/worker` Dependabot churn (rejected: pinning
Wrangler in Nix like `moq-dev/demos#55`, which would reintroduce Nix into
`deploy.yml`; switching to un-locked `bunx wrangler@<ver>`; leaving
[#434](https://github.com/moq-dev/moq.dev/pull/434) as-is).

Decided 2026-12-29 (maintainer): ✅ include the concrete
[#436](https://github.com/moq-dev/moq.dev/pull/436) CI hygiene fixes (`just ci`
child-process cleanup on `INT`/`TERM` and narrower `_bun-pin` hashing) in the
same `justfile` hardening pass.

Steps:

- **Worker dry-run trigger and merge-base (`justfile` `_pages`)**:
  - Resolve the comparison base as
    `git merge-base origin/main HEAD 2>/dev/null || git rev-parse --verify --quiet HEAD~1`
    so local feature branches behind a recent `origin/main` Wrangler bump do
    not spuriously install `worker/node_modules`, while single-commit or
    shallow queue checkouts still compare against `HEAD~1` (or validate
    unconditionally when no base resolves).
  - Expand the diff pathspec from `worker/package.json worker/bun.lock` to
    `worker/ wrangler.jsonc demos src/lib/robots.ts src/lib/site.ts bun.lock`
    so every file bundled into `worker/index.ts` (including
    `@moq/demo-voice/worker` from the `demos` submodule, `src/lib/robots.ts`,
    `src/lib/site.ts`, root `bun.lock`, `worker/**`, and `wrangler.jsonc`)
    runs `just install-worker` and
    `worker/node_modules/.bin/wrangler deploy --env live --dry-run --outdir .tmp/wrangler-check`.
  - Update the `just ci` description in `README.md` to match.
- **`just ci` process cleanup (`justfile` `ci`)**:
  - Track background stage PIDs (or run each stage cleanly and terminate live
    child jobs on `INT`/`TERM`/`EXIT`) so interrupting `just ci` never leaves
    orphaned `astro build`, `tsc`, `biome`, `bun test`, or `nix build`
    processes on shared hosts.
- **Narrow `_bun-pin` cache key (`justfile` `_bun-pin`)**:
  - Hash `flake.nix`, `flake.lock`, and the `packageManager` value from
    `package.json` (instead of all of `package.json`) so unrelated dependency
    bumps do not bust `.tmp/bun-version.stamp`.
- **Dangling `$schema` in `wrangler.jsonc`**:
  - Remove `"$schema": "./worker/node_modules/wrangler/config-schema.json"`
    (and update the line-2 comment), since `worker/node_modules` is absent on
    fresh checkouts and `wrangler deploy --dry-run` validates `wrangler.jsonc`
    whenever it changes.
- **Tune `/worker` Dependabot churn (`.github/dependabot.yml`)**:
  - Switch the `/worker` `bun` ecosystem entry from `interval: "weekly"` to
    `interval: "monthly"` (security updates still bypass cooldown and schedule).
- Verify:
  - Test `just ci` cleanly; verify editing `worker/index.ts`, `wrangler.jsonc`,
    or `src/lib/robots.ts` triggers the Wrangler dry run, while a branch with
    none of those Worker inputs changed relative to `merge-base` skips it.
  - Test interrupting `just ci` with `SIGINT` and confirm no background stage
    processes remain alive.
  - Verify bumping an unrelated dependency in `package.json` does not
    invalidate `.tmp/bun-version.stamp`, while changing `packageManager` does.
  - Run `just ci` cleanly before pushing.

## Related

- [/quest/m0/drop-deploy-bun-cache.md](/quest/m0/drop-deploy-bun-cache.md) - removes `actions/cache` from `deploy.yml`
- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - companion post-audit hardening for `#435`/`#437`/`#439`
