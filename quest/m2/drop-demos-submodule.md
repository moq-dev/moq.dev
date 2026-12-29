# [S] Drop the demos git submodule and consume published @moq/demo-* packages from npm

## Goal

`moq.dev` has zero git submodules: `@moq/demo-boy`, `@moq/demo-carla`,
`@moq/demo-voice`, and `@moq-demos/ui` (or `@moq/demo-ui`, whatever name
`moq-dev/demos` publishes) are installed from npm just like `@moq/*`,
`.gitmodules` and `demos/` are removed, CI and deploy workflows stop cloning
submodules, and `demos` ignore rules are deleted from `biome.json`,
`tsconfig.json`, and `bunfig.toml` once `kixel-ai/dotfiles#2018` cleans stale
removed submodule directories on persistent queue runners.

Non-goals: modifying demo source code here, changing `/boy`, `/carla`, or
`/voice` runtime UX, or re-introducing a local `src/lib/media.ts` copy.

## Plan

Decided 2026-12-29 (maintainer): ✅ move from the `demos` git submodule to
published `@moq/demo-*` and `@moq-demos/ui` npm packages (matching how `#437`
dropped the `moq` submodule), gated on
[moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) (rejected:
iframe-embedding `/boy`/`/carla`/`/voice` from hosted demo origins; keeping
the `demos` git submodule).

Steps:

- Remove `workspaces` from root `package.json` and replace `"workspace:*"`
  entries for `@moq/demo-boy`, `@moq/demo-carla`, `@moq/demo-voice`, and the
  shared UI package (`@moq-demos/ui` / `@moq/demo-ui`) with published npm
  semver ranges matching the current `@moq/*` release line.
- Update any imports (`astro.config.ts`, `src/layouts/global.css`,
  `src/components/*`, `worker/index.ts`) if the published UI package name or
  CSS/Worker export paths changed from the workspace layout.
- Remove the `demos` git submodule (`git rm demos`, delete `.gitmodules`), and
  regenerate `bun.lock`.
- Drop `submodules: true` from `.github/workflows/deploy.yml` and
  `.github/workflows/queue-build.yml`, remove `demos` from `justfile` Worker
  diff triggers, and group `@moq/demo-*` / `@moq-demos/ui` with `@moq/*` in
  `.github/dependabot.yml`.
- Keep the `demos` ignore entries in `biome.json`, `tsconfig.json`, and
  `bunfig.toml` if [kixel-ai/dotfiles#2018](https://github.com/kixel-ai/dotfiles/issues/2018)
  is still open (persistent queue runner slots retain removed submodule
  directories across branch switches, which caused the `#437` queue failure),
  and update `/quest/m2/drop-moq-ignore-workarounds.md` to drop both `moq` and
  `demos` ignores together once closed; otherwise delete the `demos` ignores
  here.
- Keep `src/lib/package-versions.test.ts` verifying every `@moq/*` package
  resolves to a single version in `bun.lock`.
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

- [/quest/m2/bump-demos-submodule.md](/quest/m2/bump-demos-submodule.md) - migrates `<VoiceDemo>`/`<Cat>`, `src/lib/media.ts`, and Turnstile config to `moq-dev/demos@main`'s plain-DOM exports before swapping to npm packages published from `main`

## Waiting

- moq-dev/demos: [moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) publishes `@moq/demo-boy`, `@moq/demo-carla`, `@moq/demo-voice`, and the shared UI package (`@moq-demos/ui` / `@moq/demo-ui`) to npm with built JS, `.d.ts`, CSS, `./worker`, and `./vite-plugin-moq-assets` exports. Check: `bun info @moq/demo-boy @moq/demo-carla @moq/demo-voice` (plus the UI package) all resolve published versions on npm compatible with `package.json`'s `@moq/*` range.

## Related

- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - guards all `@moq/*` resolutions in `bun.lock`
- [/quest/m2/drop-moq-ignore-workarounds.md](/quest/m2/drop-moq-ignore-workarounds.md) - removes leftover removed-submodule runner-slot ignore workarounds once `kixel-ai/dotfiles#2018` closes
