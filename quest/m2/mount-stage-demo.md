# [S] Mount @moq/demo-stage on /stage

## Goal

Mount `@moq/demo-stage` (`<moq-stage>`) on a new plain-DOM `/stage` page with
its OG card (`**Stage** over MoQ`), `/demo` entry, full-width 7th homepage card
on `/`, and `/llms.txt`, `/robotics`, and `/interactive` links once live
`stage/bay` (with its wrist camera feed and anonymous viewer teleop) is
publishing on `cdn.kixel.ai/demo`.

Non-goals: editing Stage source code inside `demos/` (fix upstream in
`moq-dev/demos` first); replacing `/world` (`@moq/demo-world`) or `/fleet`
(`@moq/demo-fleet`); stating unmeasured nominal bitrate-reduction percentages
("92–99% vs 6 Mbps H.264" from hardcoded `equivalentVideoKbps: 6000`, which
`stage/README.md:291` notes is a nominal estimate rather than a measured encode)
as benchmark claims in static copy per `VISION.md`; adding Worker routes or
Turnstile auth; or tracing custom hand-drawn Stage SVG artwork in this quest.

## Plan

Upstream Stage v1 acceptance ([moq-dev/demos#88](https://github.com/moq-dev/demos/pull/88),
merged 2026-12-29) landed `stage/` and `@moq/demo-stage`, and
[moq-dev/demos#101](https://github.com/moq-dev/demos/pull/101) (merged
2026-12-30) added `quest/m3/stage-live-hosting.md` for live cloud hosting, but
no Stage producer is publishing on `cdn.kixel.ai/demo` yet
(`cdn.kixel.ai/announced/demo` currently lists only `bbb.hang`, `boy/*.hang`,
and `carla/truck{1,2}/front.hang`, while both
`cdn.kixel.ai/fetch/demo/stage/bay/manifest` and
`cdn.kixel.ai/fetch/demo/stage/bay/status` return 404).

Settled decisions:

- Decided 2026-12-30 (maintainer, [#460](https://github.com/moq-dev/moq.dev/issues/460)):
  ✅ mount at `/stage` with plain heading `"Stage"` (OG title
  `"**Stage** over MoQ"`) and `/icons/use-case/interactive.svg` until custom
  hand-drawn Stage SVG art is traced (avoiding duplicating Fleet's
  `/icons/use-case/robotics.svg`) (rejected: heading `"3D Stage"`; gating
  launch on tracing dedicated Stage SVG art first; closing `#460`).
- Decided 2026-12-30 (maintainer, [#460](https://github.com/moq-dev/moq.dev/issues/460)):
  ✅ list Stage on both `/demo` and `/`, spanning the 7th homepage demo card
  full-width on `md:` so the 2-column grid stays balanced without a dangling
  right border (rejected: listing Stage on `/demo` only until an 8th flagship
  pairs with it; moving `"Publish"` off `/`).
- Decided 2026-12-30 (triage): ✅ gate on
  [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md) plus
  live `stage/bay` on `cdn.kixel.ai/demo`, consuming `@moq/demo-stage` from the
  `demos/stage/web` workspace if
  [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) has not
  landed yet or from npm if it has (rejected: adding
  [moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) npm publication
  as a redundant second hard wait).
- Decided 2026-12-30 (triage): ✅ mount
  `<moq-stage url={new URL("/demo", import.meta.env.PUBLIC_RELAY_URL).href}></moq-stage>`
  without `full` and pass `url` directly rather than borrowing an extra host
  `Moq.Connection` (consistent with single-demo routes `/boy` and `/fleet`).
  `stage/web/src/element.ts:22` uses `layout: "compact-default"` (unlike
  `<moq-fleet>`'s `full-default` in `fleet/web/src/element.ts:16`), and
  `shared/ui/src/embed.css:5-19` applies `aspect-ratio: 16 / 9`,
  `isolation: isolate`, and `container: embed / size` only on `:host([compact])`;
  passing `full` clears `compact` (`shared/ui/src/embed.ts:196-197`) and breaks
  `stage/web/src/style.css:196`'s `@container embed (width < 500px)` mobile HUD
  rules (rejected: passing `full`; creating a separate host `Moq.Connection`).
- Decided 2026-12-30 (triage): ✅ require upstream
  `just stage-remote-smoke https://cdn.kixel.ai/demo` in `## Waiting` so
  anonymous viewer teleop ACLs (`viewer/stage/bay/*`) are verified before
  mounting, not just `stage/bay` readback (rejected: gating only on `stage/bay`
  manifest/status readback).

Steps:

1. **Consume `@moq/demo-stage`**:
   - If [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md)
     has not landed yet, add `"demos/stage/web"` to `package.json:6-11`
     (`workspaces`) and `"@moq/demo-stage": "workspace:*"` to
     `package.json:12-19` (`dependencies`), and add `@moq/demo-stage` to
     `quest/m2/drop-demos-submodule.md`; if it has landed, install published
     `"@moq/demo-stage"` from npm.
   - Regenerate `bun.lock` and verify single-version resolution in `bun.lock`
     (and `src/lib/package-versions.test.ts`) across all `@moq/*` packages
     (`@moq/clock`, `@moq/json`, `@moq/net`, `@moq/signals`, `@moq/watch`) and
     `zod` (`three`, `@sparkjsdev/spark`, and `@noble/hashes` stay code-split
     to `/stage`).
   - Check whether `astro.config.ts` needs
     `vite.optimizeDeps.exclude: ["@moq/libav"]` (matching
     `stage/web/vite.config.ts:5`).
2. **Mount plain-DOM `src/components/stage.astro` + `src/pages/stage.mdx`**:
   - Follow [/quest/m1/plain-dom-demo-mounts.md](/quest/m1/plain-dom-demo-mounts.md)
     (plain Astro HTML + `<script>`, no SolidJS wrapper).
   - Render
     `<moq-stage url={new URL("/demo", import.meta.env.PUBLIC_RELAY_URL).href}></moq-stage>`
     without `full` (passing `url` as an HTML attribute rather than setting a
     pre-upgrade JS property) beside `<moq-watch-support show="error"></moq-watch-support>`
     in the full-bleed `max-w-6xl` wrapper matching `src/components/carla.astro`
     (or `src/components/fleet.astro` after
     [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md)).
   - In `<script>`, call `assets("/assets/")` from `@moq/watch` before
     importing `@moq/demo-stage/element` and `@moq/watch/support/element` (for
     example via `await import(...)` so static imports do not hoist ahead of
     `assets(...)`; required for `stage/web/src/video.ts:37`'s
     `Watch.Video.Decoder`). Note `@sparkjsdev/spark` decodes `.spz` splats via
     a `blob:` worker (supported by current `public/_headers`; any future strict
     CSP needs `worker-src 'self' blob:`), and `<moq-stage>`'s shadow DOM
     (`stage/web/src/view.html:1-28`) already avoids `<main>`/`<footer>`
     landmarks.
   - Keep `src/pages/stage.mdx` (`title: Stage`, a plain factual `description`
     so `src/pages/llms.txt.ts:17` and `<meta name="description">` do not fall
     back to the generic site description, `cover: /og/page/stage.png`, and
     plain heading `# Stage`) strictly factual: immutable glTF 2.0 meshes and
     baked `.spz` Gaussian Splats downloaded once over MoQ, 30 Hz binary pose
     keyframes and deltas, live `.hang` MuJoCo wrist camera video texture,
     director camera plus free-cam orbit/WASD fly, exclusive-lease arm IK and
     rover drive teleop, CPU-only producer, and a link to
     `https://github.com/moq-dev/demos/tree/main/stage`, with no marketing
     taglines or nominal bitrate-savings percentages.
3. **Update site surfaces, docs, and open sibling quests**:
   - `src/pages/demo.mdx:4,14-66` — add Stage card using
     `/icons/use-case/interactive.svg` (`alt="Stage"`, heading `"Stage"`) and
     update page `description`.
   - `src/pages/index.astro:24-61,182-211` — add Stage as the 7th demo card
     using `/icons/use-case/interactive.svg`, spanning an odd trailing card
     full-width on `md:` (`md:col-span-2 md:px-2` when
     `demos.length % 2 === 1 && i === demos.length - 1`) and omitting the
     alternating `md:border-r` right border on that full-width row so the
     2-column grid stays balanced cleanly.
   - `src/pages/llms.txt.ts:5` — add `"/stage"` to `DEMOS` (confirm
     `wrangler.jsonc:50,77` `/s*` `run_worker_first` and
     `src/pages/sitemap.xml.ts` via `src/lib/pages.ts` cover `/stage` and
     `/stage.md`).
   - `src/pages/og/[kind]/[slug].png.ts:6-22` — add
     `{ slug: "stage", title: "**Stage** over MoQ", art: "icons/use-case/interactive.svg" }`.
   - `src/pages/robotics.astro:82-86` and `src/pages/interactive.astro:81-85` —
     add `/stage` to each `reading` list.
   - `VISION.md:9,20` and `README.md:6-8,109` — add `/stage` and
     `@moq/demo-stage` alongside `/world` (without removing `/world`).
   - Update open sibling quests if still present:
     `quest/m0/browser-smoke-ci.md`,
     `quest/m0/smoke-checked-versioned-deploys.md`, and
     `quest/m2/drop-demos-submodule.md`.
4. **Verification**:
   - Run `just ci` (`biome check`, `tsc`, `quest check`, `bun test`,
     `astro build`, OG/page checks).
   - Inspect `/`, `/demo`, `/stage`, `/stage.md`, and `/og/page/stage.png` in
     `NO_OPEN=1 just dev --mode live --port 0` and `just prod live --port 0`:
     verify GLB + `.spz` splat rendering, live wrist camera texture playback,
     anonymous teleop lease claim/release, balanced desktop/mobile grid layout
     on `/`, zero duplicate `<main>`/`<footer>` landmarks, zero console errors
     (confirm `@moq/watch` `skipping missing groups` stays non-error), and zero
     WebSocket/WebTransport connects on `/`. Staging (`.env.staging` points
     `PUBLIC_RELAY_URL` at `https://cdn.kixel.wtf`, whose `/announced/demo`
     currently carries no live demo broadcasts) is expected to show
     `<moq-stage>`'s offline state on `new.moq.dev/stage`, matching `/boy` and
     `/carla`/`/fleet`.
   - Verify `GET /stage` with `Accept: text/markdown` and `GET /stage.md` serve
     clean Markdown via `wrangler dev` or Worker tests.

## Required

- [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md) - advances `demos/` onto `moq-dev/demos@main` (adding `demos/stage/web`, `@moq-demos/ui/vite-plugin-moq-assets`, and `@theme static`)

## Waiting

- moq-dev/demos: live CPU-only MuJoCo Stage producer (`quest/m3/stage-live-hosting.md`) is publishing `stage/bay` and `stage/bay/cam/wrist.hang` on `cdn.kixel.ai/demo`, and `cdn.kixel.ai/demo` permits anonymous viewer teleop publishes under `viewer/stage/bay/*`. Check: `curl -fsS https://cdn.kixel.ai/announced/demo | grep -qx 'stage/bay'`, `curl -fsS https://cdn.kixel.ai/announced/demo | grep -qx 'stage/bay/cam/wrist.hang'`, both `https://cdn.kixel.ai/fetch/demo/stage/bay/manifest` and `https://cdn.kixel.ai/fetch/demo/stage/bay/status` return HTTP 200, and upstream `just stage-remote-smoke https://cdn.kixel.ai/demo` passes anonymous lease claim/release. If `demos/` has already been removed by `quest/m2/drop-demos-submodule.md`, `bun info @moq/demo-stage` must also resolve a published version compatible with `package.json`'s `@moq/*` range.

## Closes

- [#460](https://github.com/moq-dev/moq.dev/issues/460)

## Related

- [/quest/m1/plain-dom-demo-mounts.md](/quest/m1/plain-dom-demo-mounts.md) - plain-DOM custom-element mount pattern
- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - sibling `/fleet` demo mount (uses `/icons/use-case/robotics.svg`)
- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - switches `@moq/demo-*` from submodule to npm
- [/quest/m0/browser-smoke-ci.md](/quest/m0/browser-smoke-ci.md) - smoke-tests demo routes
- [/quest/m0/smoke-checked-versioned-deploys.md](/quest/m0/smoke-checked-versioned-deploys.md) - checks deployed demo routes
- [moq-dev/demos#88](https://github.com/moq-dev/demos/pull/88) - upstream Stage v1 acceptance
- [moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) - upstream npm publishing of `@moq/demo-*` (including `@moq/demo-stage`)
- [moq-dev/demos#101](https://github.com/moq-dev/demos/pull/101) - upstream `quest/m3/stage-live-hosting.md` and npm embed packaging quests
