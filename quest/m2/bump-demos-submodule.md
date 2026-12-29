# [S] Bump demos submodule to main and reuse @moq-demos/ui/vite-plugin-moq-assets

## Goal

The `demos` submodule tracks current `moq-dev/demos` `main` (bringing in the
`boy` `Watch.Player` + NES multiplayer updates, the plain-DOM `voice` custom
element with buffer-ahead visualizer, 3s simulated network freeze, and Worker
token hardening, and the `shared/ui` embed contract), and `moq.dev` deletes its
local `src/lib/media.ts` plugin in favor of
`@moq-demos/ui/vite-plugin-moq-assets`.

Non-goals: publishing new `@moq/*` releases, modifying demo source code inside
the submodule (fix upstream in `moq-dev/demos` first), or deploying `moq.pub` /
`moq.watch` (tracked in
[/quest/m0/verify-release-embeds-and-media.md](/quest/m0/verify-release-embeds-and-media.md)).

## Plan

Decided 2026-12-29 (maintainer): ✅ bump the `demos` submodule (currently 244+
commits behind at `fadd272`) as a dedicated quest alongside the pre-release
verification gate (rejected: deferring the submodule bump).

Upstream check (2026-12-29): `moq-dev/demos` `main` keeps the same `0.22.x`
`@moq/*` ranges (`@moq/watch ^0.22.1`, `@moq/publish ^0.22.1`,
`@moq/signals ^0.22.1`, `@moq/net ^0.22.3`), preserves drop-in `VoiceDemo` and
`Cat` SSR/hydration exports (`@moq/demo-voice` and `@moq/demo-voice/cat`), and
already exports `@moq-demos/ui/vite-plugin-moq-assets` (`media("@moq/watch",
"@moq/publish")`) with empty-directory checks, conflict detection, and explicit
MIME types.

Steps:

- Update the `demos` git submodule to current `moq-dev/demos` `main` and add
  `"@moq-demos/ui": "workspace:*"` to root `devDependencies` (if needed for
  direct import resolution) while keeping root `@moq/*` ranges aligned with
  `demos` so every `@moq/*` package resolves once in `bun.lock`.
- Replace `import { media } from "./src/lib/media.ts"` in `astro.config.ts`
  with `import { media } from "@moq-demos/ui/vite-plugin-moq-assets"` called as
  `media("@moq/watch", "@moq/publish")`, and delete `src/lib/media.ts`.
  Confirm `dist/assets/` still contains the worklets and `@moq/libav`
  worker/wasm with matching byte content and Content-Types in `just dev`.
- Verify all `moq.dev` demo mounts against the updated workspace exports:
  - `src/components/voice-demo.astro` (`@moq/demo-voice` default export)
  - `src/pages/demo.mdx` and `src/pages/index.astro` (`@moq/demo-voice/cat`
    `client:visible` SSR + hydration)
  - `src/components/boy.tsx` (`<moq-boy prefix-game="boy" prefix-viewer="viewer/boy">`)
  - `src/components/carla.tsx` (`<moq-carla>`)
  - `worker/index.ts` and `worker/index.test.ts` against the hardened
    `@moq/demo-voice/worker` (`VoiceEnv` now adds optional
    `VOICE_TURNSTILE_HOSTNAMES`, strict JSON `Content-Type`, and Turnstile
    hostname verification; update local `/voice` `.dev.vars` instructions in
    `README.md` if Cloudflare test keys require `VOICE_TURNSTILE_HOSTNAMES`).
- Verify `src/pages/boy.mdx` and `src/pages/voice.mdx` copy still matches the
  mounted demos (without inventing marketing taglines).
- Regenerate `bun.lock`, run `just ci`, unconditionally run
  `just install-worker && worker/node_modules/.bin/wrangler deploy --env live --dry-run --outdir .tmp/wrangler-check`
  to prove the updated `@moq/demo-voice/worker` bundles cleanly for Cloudflare
  Workers, confirm `package-versions.test.ts` passes, and smoke-test `/`,
  `/demo`, `/boy`, `/carla`, and `/voice` in `just dev` and `just prod`.

## Related

- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - expands `package-versions.test.ts` to cover all `@moq/*` packages
- [/quest/m0/verify-release-embeds-and-media.md](/quest/m0/verify-release-embeds-and-media.md) - gates the next `main` → `release` cut
