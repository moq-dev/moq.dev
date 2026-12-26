# [S] Fix broken hero snippet, 404 doc links, and stale feature claims

## Goal

Every live non-blog page on `moq.dev` links only live canonical `doc.moq.dev`
and source URLs (no 404s or redirect-only prefixes that break `.md` fetches),
shows a working `<moq-watch>` snippet on `/`, and makes accurate 0.22 feature
and language claims without advertising deleted upstream features (`moq-e2ee`,
Dart bindings, in-browser Whisper captions).

Non-goals: writing new marketing taglines (keep copy factual per `AGENTS.md`),
rewriting or adding errata notes to historical blog posts (published posts stay
frozen as dated snapshots; `doc.moq.dev` is canonical), adding custom doc-link
CI harnesses, or bumping the `moq` submodule and updating the submodule-coupled
`/boy` links (`js/moq-boy`, `moq-lite`) owned by
[carla-boy-anarchy](/quest/m2/carla-boy-anarchy.md).

## Plan

Decided 2026-12-26 (W8-P7 prune & decide):
- ✅ Consolidate all live non-blog broken-link and stale-claim fixes (including
  deleted `moq-e2ee`, Whisper, CMAF/HLS, and unpublished `docs.rs/moq-boy/`)
  into one focused `[S]` PR without adding a static URL denylist to
  `scripts/check-pages.ts` (rejected: splitting across two overlapping `m1`
  quests; maintaining a hardcoded dead-URL denylist in CI).
- ✅ Keep `/huh` Section 4's interactive E2EE toggle
  (`src/components/huh/tracks.tsx`) framed around generic application-layer
  payload encryption and opaque track names, changing only the prose that named
  the deleted `moq-e2ee` draft (rejected: deleting the interactive toggle and
  `opaque()` helper/test, since opaque track/payload routing remains an accurate
  architectural property of MoQ relays).
- ✅ Leave published historical blog posts (`/blog/rind`, `/blog/update-022`, and
  older posts) frozen at publication without retroactive errata notes
  (rejected: maintaining post-release errata banners and version bumps across
  historical blog prose).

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
  - Line 71 (`Secure` feature item): `moq-e2ee` was deleted in
    [moq-dev/moq#13615](https://github.com/moq-dev/moq/pull/13615); update
    `"Use TLS, JWTs, and optional end-to-end encryption."` to state accurately
    what MoQ ships today (TLS 1.3 transport encryption and scoped JWT/mTLS
    authorization).
  - Remove `Dart` (`https://doc.moq.dev/lib/dart/`, which redirects to `/lib/`
    since Dart bindings were dropped) and delete the orphaned
    `public/icons/cards/dart.svg` if nothing else references it.
  - Add `C++` pointing to `https://doc.moq.dev/lib/cpp/` (reusing
    `public/icons/cards/c.svg` or adding a matching SVG icon).
  - Replace `https://doc.moq.dev/concept/layer/moq-lite` with canonical
    `https://doc.moq.dev/concept/moq-lite` (so agent `.md` suffix fetches do not
    hit 404; tracked upstream in
    [moq-dev/moq#14075](https://github.com/moq-dev/moq/issues/14075)).
- `src/pages/huh.astro` and `src/components/huh/demand.ts`:
  - Replace `https://doc.moq.dev/bin/rtc` (404) with `https://doc.moq.dev/bin/webrtc`.
  - Lines 187–191 and `demand.ts:32`: remove the deleted `moq-e2ee`
    project-draft name and reframe the fine print factually around generic
    application-layer payload encryption and opaque track names, keeping the
    interactive toggle in `src/components/huh/tracks.tsx` intact.
- `src/pages/robotics.astro` and `src/pages/interactive.astro`:
  - Replace `https://doc.moq.dev/concept/use-case/teleoperation` (404) with
    `https://doc.moq.dev/concept/use-case/` on `robotics.astro` and
    `https://doc.moq.dev/concept/use-case/interactive` on `interactive.astro`.
- `src/pages/conferencing.astro` (line 25):
  - Remove the leftover `"run in-browser Whisper captions,"` phrase from the
    `Full pipeline control in the browser` bullet (missed by
    [moq-dev/moq.dev#379](https://github.com/moq-dev/moq.dev/pull/379)).
- `src/pages/distribution.astro` (line 39):
  - Update the CMAF/HLS sentence to match `doc/concept/hang.md` and
    `doc/bin/hls.md`: `hang` supports optional CMAF framing alongside its
    default `legacy` container, and `moq export hls` packages compatible
    broadcasts (with `sync.interval`) into classic or low-latency HLS on demand.
- `src/pages/boy.mdx` (line 20):
  - Replace `[moq-boy](https://docs.rs/moq-boy/)` (`rs/moq-boy/Cargo.toml` sets
    `publish = false`) with `https://github.com/moq-dev/moq/tree/main/rs/moq-boy`.
    Leave `moq-lite` and `js/moq-boy` links to
    [carla-boy-anarchy](/quest/m2/carla-boy-anarchy.md) if it has not landed yet.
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
- Verify every updated `doc.moq.dev` URL (and its `.md` twin) returns HTTP 200,
  and run `just ci`.

## Related

- [Audit the docs](/quest/m2/audit-docs.md) - broader repository-wide doc audit
- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - updates `boy.mdx`, `carla.mdx`, and the pinned `@moq/*` packages
- [Update /demo, /watch, and /publish recipes to 0.22](/quest/m1/update-demo-and-embed-recipes.md) - refreshes copy-paste CLI, GStreamer, and web-component recipes
