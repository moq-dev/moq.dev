# [XS] Verify live moq.pub Copy link and staging media playback before release

## Goal

Before cutting the next `main` → `release` PR, live `https://moq.pub` serves
the updated bundle with `Copy link` (copying a tokenless `https://moq.watch`
URL) and `QR code`, and the npm-packaged `@moq/*` assets from
[#437](https://github.com/moq-dev/moq.dev/pull/437) are browser-verified for
live audio playback on staging `/boy` and `/carla` (`https://new.moq.dev`) and
for microphone capture + audio playback on `/voice` via the local Wrangler
setup (`README.md`'s local `/voice` development flow, since staging leaves
`/voice` unconfigured).

Non-goals: cutting or merging the `main` → `release` PR itself, or modifying
`moq.pub` source code (which lives in `moq-dev/demos`).

## Plan

Decided 2026-12-29 (maintainer): ✅ track release-readiness verification for
[#439](https://github.com/moq-dev/moq.dev/pull/439)
([#440](https://github.com/moq-dev/moq.dev/issues/440)) and
[#437](https://github.com/moq-dev/moq.dev/pull/437)'s unverified browser
audio/mic playback as a dedicated pre-release gate quest before `main` →
`release` (rejected: leaving `#440` as an un-quested issue; skipping).

Context:

- Live `https://moq.pub` (`/assets/index-B4Hs_Blg.js` on 2026-12-29) lacks both
  `Copy link` and `QR code`, whereas `https://new.moq.pub`
  (`/assets/index-DTGHQU9s.js`) has both. Shipping `#439` to `release` before
  deploying `moq-dev/demos` `sites` to `live` would drop the copy control from
  `moq.dev/publish`.
- `#437` swapped `@moq/*` from the `moq` submodule to npm and replaced the
  media asset Vite plugin, but Chrome could not reach local dev servers during
  PR validation, leaving live audio playback and mic capture unverified.

## Waiting

- Maintainer (action): dispatch `moq-dev/demos`'s
  [deploy-sites.yml](https://github.com/moq-dev/demos/blob/main/.github/workflows/deploy-sites.yml)
  to `live` so `https://moq.pub` ships `Copy link` and `QR code`; then verify
  in a real browser that: (1) `https://moq.pub` (and `moq.dev/publish` built
  in `live` mode) shows `Copy link` and copies a tokenless
  `https://moq.watch/try/...` URL without `?jwt=`, (2)
  `https://new.moq.dev/boy` and `https://new.moq.dev/carla` load `/assets/*`
  cleanly with working live audio playback, and (3) `/voice` loads `/assets/*`
  with working microphone capture and reply audio playback via the documented
  local Wrangler setup (`bun astro build --mode development && just install-worker && worker/node_modules/.bin/wrangler dev`
  against a local relay and voice worker, since `.env.staging` and staging
  `wrangler.jsonc` leave `/voice` unconfigured); delete this quest once
  verified.

## Closes

- [#440](https://github.com/moq-dev/moq.dev/issues/440)

## Related

- [/quest/m2/bump-demos-submodule.md](/quest/m2/bump-demos-submodule.md) - brings `moq.dev`'s `demos` submodule up to `moq-dev/demos` `main`
