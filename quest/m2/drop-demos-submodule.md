# [S] Drop the demos git submodule and consume published @moq/demo-* packages from npm

## Goal

`moq.dev` has zero git submodules: `@moq/demo-boy`, `@moq/demo-fleet`,
`@moq/demo-voice`, and `@moq/demo-ui` are installed from npm just like `@moq/*`,
`.gitmodules` and `demos/` are removed, CI and deploy workflows stop cloning
submodules, `.github/dependabot.yml` resumes updating `@moq/*` packages, and
`demos` ignore rules are deleted from `biome.json`, `tsconfig.json`, and
`bunfig.toml` (or deferred to a one-PR follow-up only if the transition queue
run still retains a stale `demos/` directory).

Non-goals: modifying demo source code here, changing `/boy`, `/fleet`, or
`/voice` runtime UX, or re-introducing a local `src/lib/media.ts` copy.

## Plan

Decided 2026-12-29 (maintainer): ✅ move from the `demos` git submodule to
published `@moq/demo-*` and `@moq/demo-ui` npm packages (matching how `#437`
dropped the `moq` submodule), gated on
[moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) (rejected:
iframe-embedding `/boy`/`/carla`/`/voice` from hosted demo origins; keeping
the `demos` git submodule).

Decided 2027-01-01 (orchestrator, /quest-run): ✅ require the Fleet swap first.
[moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) closed with
`@moq/demo-boy`, `@moq/demo-fleet`, `@moq/demo-voice`, `@moq/demo-stage`, and
`@moq/demo-ui` published on npm, and dropped `@moq/demo-carla` (rejected:
starting before `swap-carla-to-fleet.md`, which would leave `/carla` without a
package).

Decided 2027-01-01 (maintainer, backlog audit `/quest-plan`): ✅ keep this
sequenced directly after
[/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) (staying in
`m2` only because `#497` holds the claim on `quest/m2/swap-carla-to-fleet.md`),
pin `@moq/demo-ui`, and remove the stale `@moq/*` ignore in
`.github/dependabot.yml` once the submodule is gone (rejected: merging into
`#497`; keeping `@moq/*` ignored in Dependabot).

Steps:

- Remove `workspaces` from root `package.json` and replace `"workspace:*"`
  entries for `@moq/demo-boy`, `@moq/demo-fleet`, `@moq/demo-voice`, and
  `@moq/demo-ui` with published npm semver ranges matching the current `@moq/*`
  release line.
- Update any imports (`astro.config.ts`, `src/layouts/global.css`,
  `src/components/*`, `worker/index.ts`) if the published package export paths
  differ from the workspace layout.
- Remove the `demos` git submodule (`git rm demos`, delete `.gitmodules`), and
  regenerate `bun.lock`.
- Drop `submodules: true` from `.github/workflows/deploy.yml` and
  `.github/workflows/queue-build.yml`, and remove `demos` from `justfile`'s
  Worker diff triggers.
- Update `.github/dependabot.yml`: remove `- dependency-name: "@moq/*"` from
  `ignore` (whose only reason was keeping media packages synced with the `demos`
  submodule) and group `@moq/*` (including `@moq/demo-*` and `@moq/demo-ui`) so
  `bun.lock` updates stay atomic.
- Remove the `demos` ignore entries from `biome.json`, `tsconfig.json`, and
  `bunfig.toml` (note: [kixel-ai/quest#2946](https://github.com/kixel-ai/quest/pull/2946)
  is merged, though `.github/workflows/queue-build.yml` uses
  `actions/checkout@v7` directly; if the transition queue run retains a leftover
  `demos/` directory, keep the ignore for one PR and drop it in a follow-up).
- Keep `src/lib/package-versions.test.ts` verifying every `@moq/*` package
  resolves to a single version in `bun.lock`, and tighten
  `src/lib/invariants.test.ts` to disallow any `.gitmodules` entries and any
  `workspace:*` `@moq/demo-*` specs once the `demos` submodule is removed.
- Update `README.md`, `AGENTS.md`, `VISION.md`, and `quest/README.md` to remove
  submodule setup instructions (`git submodule update --init`) and references to
  the `demos` submodule.
- Verify:
  - Run `just ci` cleanly (including Wrangler dry-run and `worker/check-dist.mjs`
    with `@moq/demo-voice/worker` bundled from `node_modules`).
  - Verify `/`, `/demo`, `/boy`, `/fleet`, `/voice`, and
    `/blog/webrtc-is-still-the-problem` in `just dev` / `just smoke` and
    `wrangler dev` for `/voice/token`.

## Required

- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - swaps `@moq/demo-carla`, which will never be on npm, for the published `@moq/demo-fleet`
