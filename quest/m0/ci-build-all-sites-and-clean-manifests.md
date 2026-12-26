# [S] Build all three sites in just ci and simplify workspace manifests

## Goal

`just ci` (and therefore Kixel Queue before landing to `main`) builds and checks
all three deployed sites (`moq.dev`, `moq.pub`, and `moq.watch`) plus
`scripts/headers.ts` through one shared `just build` recipe instead of duplicating
Astro build commands and skipping the two player sites. Dependency installation is
decoupled from `build` so `.github/workflows/deploy.yml` stops running `bun install`
(and `moq/js/libav`'s Nix postinstall) twice while laptop `just deploy` and
`just prod` still install fresh frozen dependencies automatically. `package.json`
replaces its hand-maintained `moq/js/*` list with a workspace glob, and the
leftover `pnpm-workspace.yaml` is deleted.

Non-goals: bumping the `moq` submodule (`/quest/m2/carla-boy-anarchy.md`), switching
`just check` to `bun check` (`/quest/m2/bun-1-5.md`), splitting `flake.nix`'s art
tools out of the default shell (`/quest/m2/split-art-devshell.md`), changing
interactive `just dev*` / `just cards` / `just og` recipes, adding a `development`
mode to `scripts/headers.ts` / `src/lib/robots.ts` (`_headers` is a Cloudflare
deploy artifact for `staging` and `live`), or adding caching inside upstream
`moq/js/libav/build.ts` (belongs in `moq-dev/moq` per `AGENTS.md`).

## Plan

Verified against `justfile`, `package.json`, `pnpm-workspace.yaml`, and
`.github/workflows/deploy.yml`:

- **Close the `just ci` multi-site blind spot and stop `deploy.yml` double-install**
  (`justfile:10-31`, `69-110`, `.github/workflows/deploy.yml:44-45`):
  - `justfile:24-31` (`ci`) currently runs `bun astro build --mode live`,
    `scripts/check-og.ts`, and `scripts/check-pages.ts`, but **never builds
    `sites/pub` or `sites/watch` and never runs `scripts/headers.ts`**. Because PRs
    run no CI and Kixel Queue gates merges solely on `just ci`, any breakage in
    `sites/pub` or `sites/watch` bundling, worklet emission, or `scripts/headers.ts`
    lands on `main` and breaks `.github/workflows/deploy.yml` post-merge.
  - Meanwhile, `justfile:69-82` (`build`) repeats `bun astro build` and
    `scripts/check-og.ts` and starts with unfrozen `bun i`, so `deploy.yml:44-45`
    runs `bun install --frozen-lockfile` immediately followed by unfrozen `bun i`
    inside `just build`, triggering `postinstall` (`bun run --cwd moq/js/libav build`)
    a second time on every deploy.
  - Add an `install` recipe (`bun install --frozen-lockfile`), remove `bun i` from
    `build`, and wire `install` as a prerequisite on `deploy`
    (`deploy env="staging": install (build env) (deploy-upload env)`) and `prod`
    (`prod: install (build "live")`) so laptop deploys and previews always build
    against current locked `node_modules` and `moq/js/libav/dist` without mutating
    `bun.lock`. Leave `dev`, `dev-pub`, `dev-watch`, `cards`, `og`, and `fix`
    untouched so fresh-clone local commands (`README.md:36`) keep working out of the
    box.
  - Have `ci` depend on `check test` (where `check` already runs
    `bun install --frozen-lockfile`) and invoke `just build live` before
    `bun scripts/check-pages.ts` and the flake's `bun-version` check, so all three
    sites (`dist`, `sites/pub/dist`, `sites/watch/dist`), `check-og.ts`,
    `headers.ts`, and `check-pages.ts` are verified through one build path with a
    single install.
- **Replace brittle manual `moq/js/*` workspaces and delete `pnpm-workspace.yaml`**
  (`package.json:6-24`, `pnpm-workspace.yaml`, `bun.lock`,
  `quest/m2/carla-boy-anarchy.md:37-39`):
  - Delete `pnpm-workspace.yaml` (unused pre-Bun leftover with zero references; Bun
    ignores it).
  - Replace the manually enumerated `moq/js/*` entries in `package.json` `workspaces`
    with `"moq/js/*"`, keeping `"moq/demo/carla/web"` explicit (so `moq/demo/pub`
    and `moq/demo/web` stay excluded). Regenerate `bun.lock` with `bun install`.
    This stops future `moq` submodule bumps from failing whenever upstream adds,
    renames, or deletes an internal transitive package under `moq/js/`.
  - If `quest/m2/carla-boy-anarchy.md` is still open when this quest lands, update
    its workspace steps (`quest/m2/carla-boy-anarchy.md:37-39`) so it only adds
    `moq/demo/boy` rather than listing already-globbed `moq/js/*` directories.
- **Verify**:
  - Confirm `just ci` builds `dist/`, `sites/pub/dist/`, and `sites/watch/dist/`,
    runs `scripts/headers.ts`, `scripts/check-og.ts`, and `scripts/check-pages.ts`,
    and invokes `bun install` only once.
  - Confirm `just build staging` writes `X-Robots-Tag: noindex` to `_headers` in all
    three `dist/` directories and `just build live` leaves `_headers` without
    `noindex`.
  - Confirm `git status` shows no lockfile changes from `just build`.

## Related

- [Split art tools out of the default Nix shell](/quest/m2/split-art-devshell.md) - trims Playwright/Chromium and tracing tools out of the default dev shell used by `just ci`
- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - benefits immediately from `"moq/js/*"` workspace globbing when upstream adds/removes `moq/js/` packages
- [Adopt Bun 1.5 and switch just check to bun check](/quest/m2/bun-1-5.md) - edits the same `justfile` `check` recipe
- [Audit build and CI cost](/quest/m2/audit-cost.md) - measures build and CI timings once the pipeline is unified
- [Audit dependencies](/quest/m2/audit-deps.md) - tracks remaining unused devDependencies such as `@microsoft/api-extractor`
