# [S] Drop the demos git submodule and consume published @moq/demo-* packages from npm

## Goal

`moq.dev` has zero git submodules: `@moq/demo-boy`, `@moq/demo-fleet` (or
`@moq/demo-carla` if
[/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md)
has not landed yet), `@moq/demo-voice`, and `@moq-demos/ui` (or `@moq/demo-ui`,
whatever name `moq-dev/demos` publishes) are installed from npm just like
`@moq/*`, `.gitmodules` and `demos/` are removed, CI and deploy workflows stop
cloning submodules, and `demos` ignore rules are deleted from `biome.json`,
`tsconfig.json`, and `bunfig.toml` (or deferred to a one-PR follow-up if the
transition queue run still retains a stale `demos/` directory).

Non-goals: modifying demo source code here, changing `/boy`, `/carla`, or
`/voice` runtime UX, or re-introducing a local `src/lib/media.ts` copy.

## Plan

Decided 2026-12-29 (maintainer): ✅ move from the `demos` git submodule to
published `@moq/demo-*` and `@moq-demos/ui` npm packages (matching how `#437`
dropped the `moq` submodule), gated on
[moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) (rejected:
iframe-embedding `/boy`/`/carla`/`/voice` from hosted demo origins; keeping
the `demos` git submodule).

Decided 2027-01-01 (orchestrator, /quest-run): ✅ require the Fleet swap first.
[moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) closed with
`@moq/demo-boy`, `@moq/demo-fleet`, `@moq/demo-voice`, `@moq/demo-stage`, and
`@moq/demo-ui` on npm, but it dropped `@moq/demo-carla`, which `/carla` still
mounts (rejected: starting now, which would leave `/carla` without a package).

Steps:

- Remove `workspaces` from root `package.json` and replace `"workspace:*"`
  entries for each mounted `@moq/demo-*` package (`@moq/demo-boy`,
  `@moq/demo-fleet` or `@moq/demo-carla`, `@moq/demo-voice`) and the shared UI
  package (`@moq-demos/ui` / `@moq/demo-ui`) with published npm semver ranges
  matching the current `@moq/*` release line.
- Update any imports (`astro.config.ts`, `src/layouts/global.css`,
  `src/components/*`, `worker/index.ts`) if the published UI package name or
  CSS/Worker export paths changed from the workspace layout.
- Remove the `demos` git submodule (`git rm demos`, delete `.gitmodules`), and
  regenerate `bun.lock`.
- Drop `submodules: true` from `.github/workflows/deploy.yml` and
  `.github/workflows/queue-build.yml`, remove `demos` from `justfile` Worker
  diff triggers, and group `@moq/demo-*` / `@moq-demos/ui` with `@moq/*` in
  `.github/dependabot.yml`.
- Remove the `demos` ignore entries from `biome.json`, `tsconfig.json`, and
  `bunfig.toml` if the transition run cleans retired submodules (note:
  `queue-build.yml` uses `actions/checkout@v7` directly, so the transition run
  may still retain a leftover `demos/` directory unless `queue-build.yml`
  cleans retired gitlinks or adopts `kixel-ai/quest`'s `queue-run` from
  [kixel-ai/quest#2946](https://github.com/kixel-ai/quest/pull/2946)); if the
  transition run hits a leftover `demos/` directory, keep the ignore for one PR
  and drop it in a follow-up.
- Keep `src/lib/package-versions.test.ts` verifying every `@moq/*` package
  resolves to a single version in `bun.lock`, and tighten
  `src/lib/invariants.test.ts` to disallow any `.gitmodules` entries and any
  `workspace:*` `@moq/demo-*` specs once the `demos` submodule is removed.
- Update `README.md`, `AGENTS.md`, `VISION.md`, and `quest/README.md` to remove
  submodule setup instructions (`git submodule update --init`) and references to
  the `demos` submodule.
- Verify:
  - Run `just ci` cleanly (including Wrangler dry-run for `@moq/demo-voice/worker`
    bundled from `node_modules`).
  - Verify `/`, `/demo`, `/boy`, `/carla`, `/voice`, and
    `/blog/webrtc-is-still-the-problem` in `just dev` / `just smoke` and
    `wrangler dev` for `/voice/token`.

## Required

- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - swaps `@moq/demo-carla`, which will never be on npm, for the published `@moq/demo-fleet`
