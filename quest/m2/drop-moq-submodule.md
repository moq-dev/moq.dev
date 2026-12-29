# [S] Drop the moq git submodule and consume published @moq/* from npm

## Goal

`moq.dev` consumes `@moq/*` packages from npm—matching `moq-dev/demos`—and removes the `moq` git submodule, the `postinstall` `@moq/libav` Nix build, and Nix installation from `.github/workflows/deploy.yml`. Running `bun install` and `just build live` succeeds without Nix or the `moq` submodule, each local demo (`/boy`, `/carla`, `/voice`) still loads its AudioWorklets and `@moq/libav` audio fallback from `/assets/`, and CI verifies a single resolved version of `@moq/watch`, `@moq/publish`, and `@moq/signals` across `moq.dev` and `demos/*`.

Non-goals: dropping the `demos` git submodule, changing `@moq/*` upstream package layouts, or updating `/lab` (tracked separately in `/quest/m2/browser-latency-lab.md`).

## Plan

Decided 2026-12-28 (maintainer): ✅ drop the `moq` git submodule and consume published `@moq/*` from npm so `moq.dev` matches `moq-dev/demos` and removes Nix from install and deploy (rejected: keeping the `moq` submodule alongside `demos`).

Steps:

- Remove the `moq` git submodule (`git rm moq`, delete the `[submodule "moq"]` entry in `.gitmodules`), remove `"moq/js/*"` and unused `"demos/world/web"` from `workspaces` in `package.json`, and remove `moq` ignore entries from `tsconfig.json`, `bunfig.toml`, and `biome.json`.
- Remove `"postinstall": "bun run --cwd moq/js/libav build"` from `package.json` and `/// <reference path="./moq/js/common/worklet.d.ts" />` from `env.d.ts`.
- Switch `@moq/watch`, `@moq/publish`, `@moq/hang`, and `@moq/libav` in `package.json` from `workspace:*` to published npm semver ranges matching `demos/` (currently `^0.22.1` / `^0.22.0`). Remove unused monorepo leftover packages from `package.json` (`@moq/common`, `@moq/auth`, `@moq/json`, `@moq/clock`, `@microsoft/api-extractor`, `sharp`, and `rolldown`). Regenerate `bun.lock` with `bun install`.
- Rewrite `src/lib/media.ts` to copy (during `buildStart` via `emitFile`) and serve (in `configureServer` middleware) the prebuilt files in `node_modules/@moq/watch/assets/*` and `node_modules/@moq/publish/assets/*` into `/assets/` (published `@moq/watch` and `@moq/publish` already compile away `?worklet` imports and bundle their worklets alongside the `@moq/libav` worker and wasm in `assets/*`). Drop both `@moq/common/vite-plugin-*` / `@moq-demos/ui/vite-plugin-*` imports.
- Exclude `@moq/*` from `.github/dependabot.yml`'s weekly `bun` group so root `@moq/*` ranges always move together with `demos` submodule bumps, and add a unit test in `src/lib/` (run by `just ci`) that inspects `bun.lock` and fails if more than one version of `@moq/watch`, `@moq/publish`, or `@moq/signals` is resolved across the workspace.
- In `flake.nix`, drop `pkgs.python3` from `devShells.art` and update the default shell's `pkgs.python3` comment to reference `tools/rind/refresh.ts` rather than `moq/js/libav/stage.ts`.
- Update `.github/workflows/deploy.yml` to drop `cachix/install-nix-action` and `nix build ... nixpkgs#just`: install `bun` via `oven-sh/setup-bun` and either run the build/check/wrangler commands directly or use a SHA-pinned `just` installer so staging and live deploys need no Nix.
- Update stale `moq` submodule and `@moq/libav` install references in `README.md`, `AGENTS.md`, `VISION.md`, `justfile` (`install:` comment), `quest/README.md`, and `quest/m2/browser-latency-lab.md` (update both its first step and its `## Waiting` condition to require the lab package to be published to npm rather than merely on `moq-dev/moq` `main`).
- Verify:
  - `bun install --frozen-lockfile` succeeds in a shell without `nix` on `PATH` and the `bun.lock` test confirms a single copy of `@moq/watch`, `@moq/publish`, and `@moq/signals`.
  - `just ci` passes cleanly, and `dist/assets/` contains `render-worklet.js`, `capture-worklet.js`, and the `@moq/libav` worker/wasm files.
  - Smoke-test `just dev` and `just prod` in a browser on `/boy`, `/carla`, and `/voice`, confirming `/assets/` serves worklets and `@moq/libav` as JavaScript/Wasm (200 OK) with working audio playback and mic capture.
  - On `/watch?project=demo&name=bbb.hang` and `/publish`, verify the hosted iframes and local support elements load. The frames fetch worklets from their own origins.

## Related

- `/quest/m2/browser-latency-lab.md` - consumes the upstream lab package from npm once the `moq` submodule is removed
- `/quest/m2/bun-1-5.md` - also edits `flake.nix` and `package.json`
