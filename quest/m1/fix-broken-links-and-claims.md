# [S] Fix broken hero snippet, 404 doc links, and stale feature claims

## Goal

Every non-blog page on `moq.dev` links only live canonical `doc.moq.dev` URLs
(no 404s or redirect-only prefixes that break `.md` fetches), shows a working
`<moq-watch>` snippet on `/`, and makes accurate 0.22 feature and language
claims, guarded by a build-time link check in `just ci`.

Non-goals: writing new marketing taglines (keep copy factual per `AGENTS.md`),
rewriting historical blog posts, or bumping the `moq` submodule (owned by
[carla-boy-anarchy](/quest/m2/carla-boy-anarchy.md)).

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ fix all verified 404
links, broken snippets, and false feature claims on live non-blog pages in one
focused PR with a `scripts/check-pages.ts` regression guard (rejected: bundling
with the `moq` submodule migration, which would delay fixing active 404s; fixing
links without a CI guard).

Culprits verified by git history:
- `/bin/rtc` 404 in `src/pages/huh.astro`: [moq-dev/moq.dev#325](https://github.com/moq-dev/moq.dev/pull/325).
- `/concept/use-case/teleoperation` 404 in `src/pages/robotics.astro` and
  `src/pages/interactive.astro`: [moq-dev/moq.dev#289](https://github.com/moq-dev/moq.dev/pull/289).
- Hero `<moq-watch>` snippet (`url` combining project and broadcast, missing
  `name` and `<canvas>`) and stale `Dart` language link in `src/pages/index.astro`:
  [moq-dev/moq.dev#154](https://github.com/moq-dev/moq.dev/pull/154) and
  [moq-dev/moq.dev#356](https://github.com/moq-dev/moq.dev/pull/356).

Steps:

- `src/pages/index.astro`:
  - Fix the hero `<moq-watch>` pill so it uses the real split attributes and
    required canvas child (e.g., `<moq-watch url="https://cdn.moq.dev/demo" name="bbb.hang"><canvas></canvas></moq-watch>`).
  - Remove `Dart` (`https://doc.moq.dev/lib/dart/`, which redirects to `/lib/`
    since Dart bindings were dropped) and delete the orphaned
    `public/icons/cards/dart.svg` if nothing else references it.
  - Add `C++` pointing to `https://doc.moq.dev/lib/cpp/` (reusing
    `public/icons/cards/c.svg` or adding a matching SVG icon).
  - Replace `https://doc.moq.dev/concept/layer/moq-lite` with canonical
    `https://doc.moq.dev/concept/moq-lite` (so agent `.md` suffix fetches do not
    hit 404; tracked upstream in
    [moq-dev/moq#14075](https://github.com/moq-dev/moq/issues/14075)).
- `src/pages/huh.astro`:
  - Replace `https://doc.moq.dev/bin/rtc` (404) with `https://doc.moq.dev/bin/webrtc`.
- `src/pages/robotics.astro` and `src/pages/interactive.astro`:
  - Replace `https://doc.moq.dev/concept/use-case/teleoperation` (404) with
    `https://doc.moq.dev/concept/use-case/` on `robotics.astro` and
    `https://doc.moq.dev/concept/use-case/interactive` on `interactive.astro`.
- `src/pages/watch.mdx`, `src/pages/publish.mdx`, and `src/pages/voice.mdx`:
  - Canonicalize `https://doc.moq.dev/lib/js/@moq/watch` → `/lib/js/watch`,
    `/lib/js/@moq/publish` → `/lib/js/publish`, and `/concept/layer/web-socket` →
    `/concept/transport`.
  - Remove the removed in-browser WebGPU/Whisper automatic captions claim; state
    factually that `@moq/watch` renders publisher-supplied caption/text tracks
    (`vtt`, `utf8`, `transcript`, `cea608`).
  - Clarify that `@moq/libav` is the `AudioDecoder`/`AudioEncoder` fallback
    where WebCodecs audio is unavailable (not a blanket Safari fallback, since
    Safari 16.4+ uses WebCodecs `VideoDecoder`).
  - On `publish.mdx`, fix "No encoding or bandwidth usage until a viewer needs
    it" to state accurately that audio buffers raw PCM on demand by default
    while video encodes continuously unless `onDemand: "all"` is configured.
- `src/pages/contribution.astro`:
  - Update `"ingest RTMP, SRT, and WHIP via moq-cli—one protocol for ingest and
    delivery over QUIC with BBR"` to reflect the `moq` CLI and `kuic`'s default
    KBR congestion control.
- `scripts/check-pages.ts`:
  - Add a build-time check over all non-blog `dist/**/index.html` files that
    rejects deprecated/dead `doc.moq.dev` URLs (`/concept/layer/`,
    `/lib/js/@moq/`, `/lib/rs/crate/`, `/lib/dart`, `/bin/rtc`,
    `/concept/use-case/teleoperation`).
- Verify every updated `doc.moq.dev` URL and its `.md` twin return HTTP 200, and
  run `just ci`.

## Related

- [Audit the docs](/quest/m2/audit-docs.md) - broader repository-wide doc audit
- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - updates `boy.mdx`, `carla.mdx`, and the pinned `@moq/*` packages
- [Update /demo, /watch, and /publish recipes to 0.22](/quest/m1/update-demo-and-embed-recipes.md) - refreshes copy-paste CLI, GStreamer, and web-component recipes
