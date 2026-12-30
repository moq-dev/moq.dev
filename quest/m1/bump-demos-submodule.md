# [S] Bump demos submodule for plain-DOM Voice/Cat and shared asset plugin

## Goal

Bump the `demos` submodule onto `moq-dev/demos@main`, delete `src/lib/media.ts`
in favor of `@moq-demos/ui/vite-plugin-moq-assets`, mount `<moq-voice>` and
`<moq-cat>` directly as plain-DOM custom elements (dropping
`@source "../../demos/voice/src"`), align Turnstile hostname config and
`@theme static` tokens with `#49`/`#50`, and verify `/`, `/demo`, `/boy`,
`/carla`, and `/voice`.

Non-goals: publishing new `@moq/*` releases, modifying demo source code inside
the submodule (fix upstream in `moq-dev/demos` first), swapping `@moq/demo-carla`
to `@moq/demo-fleet` (tracked in
[/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md)),
churning unrelated Solid islands (`/huh`, `/blog/rind`), or deploying
`moq.pub` / `moq.watch`.

## Plan

The `demos` submodule is currently pinned at `fadd2724`. The prior gate on
[moq-dev/demos#64](https://github.com/moq-dev/demos/pull/64) is cleared:
[moq-dev/demos#72](https://github.com/moq-dev/demos/pull/72) reverted `#64` and
[moq-dev/demos#81](https://github.com/moq-dev/demos/pull/81) re-landed a
rewritten, deterministically tested `voice/src/freeze.ts` fixing all four
regressions. Bumping onto `moq-dev/demos@main` brings in:

- [moq-dev/demos#41](https://github.com/moq-dev/demos/pull/41):
  `@moq-demos/ui/vite-plugin-moq-assets` (`media(...)`).
- [moq-dev/demos#47](https://github.com/moq-dev/demos/pull/47): Solid-free
  plain-DOM `<moq-voice>`, `<moq-cat>`, and `VoiceSession`.
- [moq-dev/demos#49](https://github.com/moq-dev/demos/pull/49): hardened
  `/voice/token` Worker (`application/json`, `VOICE_KEY` scope validation,
  Turnstile `hostname` verification, and `VOICE_TURNSTILE_HOSTNAMES`).
- [moq-dev/demos#50](https://github.com/moq-dev/demos/pull/50): fail-closed
  `EmbedElement`, `BorrowedConnection`, and host theme-token shadowing guard.
- [moq-dev/demos#53](https://github.com/moq-dev/demos/pull/53): `Watch.Player`
  in `@moq/demo-boy`.
- [moq-dev/demos#81](https://github.com/moq-dev/demos/pull/81),
  [moq-dev/demos#85](https://github.com/moq-dev/demos/pull/85), and
  [moq-dev/demos#98](https://github.com/moq-dev/demos/pull/98): fixed voice
  network freeze control, CARLA page-landmark cleanup, and `@moq/publish`
  `0.22.2`.

Decided 2026-12-29 ([#447](https://github.com/moq-dev/moq.dev/issues/447)): ✅
migrate `<VoiceDemo>` and `<Cat>` to plain-DOM `<moq-voice>` / `<moq-cat>`
custom elements instead of keeping Solid wrapper islands (unblocking removal of
the temporary `{ t: "<moq-cat ...>" }` SSR shim in `moq-dev/demos`).

Decided 2026-12-30 (maintainer): ✅ unblock this quest and promote it from `m2`
to `m1` now that `moq-dev/demos#72` + `#81` resolved the `#64` regression.

Steps:

1. Bump the `demos` submodule to `moq-dev/demos@main` (keep `fadd2724` as the
   prior good rollback pointer). Add `"@moq-demos/ui": "workspace:*"` to root
   `devDependencies` if needed for direct import resolution from
   `astro.config.ts`, and keep `@moq/*` ranges aligned (including
   `@moq/publish` `^0.22.2`) so `src/lib/package-versions.test.ts` passes with
   a single resolution in `bun.lock` (also verify `@moq/net` resolves once
   across the site and demos).
2. Delete `src/lib/media.ts` and update `astro.config.ts` to
   `import { media } from "@moq-demos/ui/vite-plugin-moq-assets"` called as
   `media("@moq/watch", "@moq/publish")`. Verify `dist/assets/` emits the audio
   worklets and `@moq/libav` worker/wasm files with matching `text/javascript`
   and `application/wasm` Content-Types.
3. Replace `<VoiceDemo client:only="solid-js" />` in
   `src/components/voice-demo.astro` with plain-DOM
   `<moq-voice full ...></moq-voice>` (passing `url` built from
   `PUBLIC_VOICE_RELAY_URL` and `PUBLIC_VOICE_PROJECT` when both are set, and
   `site-key` when `PUBLIC_TURNSTILE_SITE_KEY` is set) plus a client `<script>`
   that calls `assets("/assets/")` on both `@moq/publish` and `@moq/watch`
   before registering `@moq/demo-voice/element` (for example via
   `await import("@moq/demo-voice/element")`, since `voice/src/element.ts` does
   not call `assets("/assets/")` at module load).
   Delete `src/solid-elements.d.ts` once the external VoiceDemo SolidJS source
   no longer renders `<moq-watch>` or `<moq-publish>`.
4. Replace `<Cat client:visible babble ... />` Solid islands in
   `src/pages/index.astro` and `src/pages/demo.mdx` with plain-DOM
   `<moq-cat babble ...></moq-cat>` (via a thin `src/components/cat.astro` with
   `<script>import "@moq/demo-voice/cat";</script>`). After landing, file a
   follow-up issue in `moq-dev/demos` to drop the temporary
   `{ t: "<moq-cat ...>" }` SSR shim in `voice/src/cat.ts`.
5. Update `src/layouts/global.css`: remove unused
   `@source "../../demos/voice/src";`, switch `@theme` to `@theme static` (or
   verify every `--color-*` and `--font-*` token read by
   `demos/shared/ui/src/theme.css` stays emitted on `:root` per
   `demos/shared/ui/EMBED.md`), and trim the `moq-carla` override block against
   `demos/carla/web/src/style.css`'s `--_*` aliases (keeping only non-inherited
   overrides such as `--map-bg` and `--accent-hover`).
6. Align Worker and Turnstile configuration with `moq-dev/demos#49`:
   configure/document `VOICE_TURNSTILE_HOSTNAMES=example.com` for local dev
   Turnstile test keys (`README.md` `.dev.vars` / `wrangler.jsonc` local `vars`,
   which named environments do not inherit) so local `wrangler dev` on
   `localhost` does not reject with `403 challenge`; confirm live `moq.dev`
   leaves `VOICE_TURNSTILE_HOSTNAMES` unset so Turnstile's hostname matches the
   request hostname (staging keeps `/voice` unconfigured); and add
   `/voice/token` tests (`415` non-JSON, `503` unconfigured) to
   `worker/index.test.ts`. Update the non-JSON case in `worker/check-dist.mjs`
   to expect `415` too, keeping malformed JSON at `403`. If key validation now
   precedes the challenge check, use a locally generated test key for that run.
7. Verify `src/components/boy.astro`, `src/components/carla.astro`, and
   `src/pages/{boy,carla,voice}.mdx` copy against
   fail-closed `EmbedElement` (`#50`) and `Watch.Player` (`#53`) without
   inventing taglines.
8. Regenerate `bun.lock` and run `just ci`. For every submodule bump, run
   `just install-worker && worker/node_modules/.bin/wrangler deploy --env live --dry-run --outdir .tmp/wrangler-check`
   to verify that the updated `@moq/demo-voice/worker` bundles cleanly for
   Cloudflare Workers, even when the Worker manifests are unchanged. Verify
   `/`, `/demo`, `/boy`, `/carla`, `/voice`, and
   `/blog/webrtc-is-still-the-problem` in `just dev` and `just prod` (checking
   plain-DOM custom-element loading and hosted `/assets/` URLs). Use the local
   Wrangler flow documented in `README.md` to exercise `/voice/token` mint and
   error paths.

## Closes

- [#447](https://github.com/moq-dev/moq.dev/issues/447)

## Related

- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - swaps `@moq/demo-carla` to `@moq/demo-fleet` once live Fleet streams on `cdn.kixel.ai`
