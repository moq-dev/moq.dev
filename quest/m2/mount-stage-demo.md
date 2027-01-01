# [S] Mount @moq/demo-stage on /stage

## Goal

Mount the published `@moq/demo-stage` (`<moq-stage>`) npm package on a new
plain-DOM `/stage` page with its OG card (`**Stage** over MoQ`), `/demo` entry,
full-width 7th homepage card on `/`, and `/llms.txt`, `/robotics`, and
`/interactive` links once a live Stage producer is publishing `stage/bay` on
`cdn.kixel.ai/demo` and listed in `https://demo.moq.dev/demos.json`.

Non-goals: modifying Stage source code in this repo (fix upstream in
`moq-dev/demos`), consuming `demos/stage/web` via git submodule, stating
unmeasured nominal bitrate-reduction percentages (`equivalentVideoKbps: 6000`)
as benchmark claims in static copy per `VISION.md`, adding Worker routes or
Turnstile auth, or tracing custom hand-drawn Stage SVG artwork in this quest.

## Plan

Stage v1's Azure `stage/bay` VM was deallocated on 2026-12-31, Stage was
unlisted from `demo.moq.dev/demos.json`
([moq-dev/demos#167](https://github.com/moq-dev/demos/pull/167)), and upstream
`moq-dev/demos/quest/m3/README.md` holds `moq.dev` mounting until a local GPU
host runs the live producer. `@moq/demo-stage` is already published on npm.

Settled decisions:

- Decided 2026-12-30 (maintainer, [#460](https://github.com/moq-dev/moq.dev/issues/460)):
  ✅ mount at `/stage` with plain heading `"Stage"` (OG title
  `"**Stage** over MoQ"`) and `/icons/use-case/interactive.svg` until custom
  hand-drawn Stage SVG art is traced (rejected: heading `"3D Stage"`; gating
  launch on tracing dedicated Stage SVG art first; closing `#460`).
- Decided 2026-12-30 (maintainer, [#460](https://github.com/moq-dev/moq.dev/issues/460)):
  ✅ list Stage on both `/demo` and `/`, spanning an odd trailing homepage demo
  card full-width on `md:` so the 2-column grid stays balanced (rejected:
  listing Stage on `/demo` only; moving `"Publish"` off `/`).
- Decided 2026-12-30 (triage): ✅ mount
  `<moq-stage url={new URL("/demo", import.meta.env.PUBLIC_RELAY_URL).href}></moq-stage>`
  without `full` (so `:host([compact])` keeps `aspect-ratio: 16 / 9` and
  `@container embed` mobile HUD rules working) and require upstream
  `just stage-remote-smoke https://cdn.kixel.ai/demo` so anonymous viewer teleop
  ACLs (`viewer/stage/bay/*`) are verified before mounting (rejected: passing
  `full`; gating only on readback).
- Decided 2027-01-01 (maintainer, backlog audit `/quest-plan`): ✅ keep this
  parked in `m2`, consume `@moq/demo-stage` from npm only, and gate on the
  local GPU host live-publishing `stage/bay` plus Stage appearing in
  `https://demo.moq.dev/demos.json` (rejected: dropping `#460` from `quest/`;
  keeping obsolete `demos/stage/web` submodule steps).

Steps:

1. **Install `@moq/demo-stage` from npm**:
   - Add `"@moq/demo-stage"` (matching `package.json`'s `@moq/*` release line)
     and regenerate `bun.lock`. Confirm `src/lib/package-versions.test.ts`
     passes with single-version resolution across all `@moq/*` packages and
     `zod`, and that `three`, `@sparkjsdev/spark`, and `@noble/hashes` stay
     code-split to `/stage`.
   - Check whether `astro.config.ts` needs
     `vite.optimizeDeps.exclude: ["@moq/libav"]`.
2. **Mount plain-DOM `src/components/stage.astro` + `src/pages/stage.mdx`**:
   - Render
     `<moq-stage url={new URL("/demo", import.meta.env.PUBLIC_RELAY_URL).href}></moq-stage>`
     without `full` beside `<moq-watch-support show="error"></moq-watch-support>`
     in the full-bleed `max-w-6xl` wrapper matching `src/components/fleet.astro`
     (or `src/components/boy.astro`).
   - In `<script>`, call `assets("/assets/")` from `@moq/watch` before
     `await import("@moq/demo-stage/element")` and
     `await import("@moq/watch/support/element")`.
   - Keep `src/pages/stage.mdx` (`title: Stage`, factual `description`,
     `cover: /og/page/stage.png`, `# Stage`) strictly factual: glTF 2.0 meshes
     and baked `.spz` Gaussian Splats over MoQ, pose tracks, live `.hang` wrist
     camera video texture, director camera + free-cam orbit/WASD, exclusive-lease
     teleop, and link to `https://github.com/moq-dev/demos/tree/main/stage`,
     with no taglines or unmeasured nominal bitrate percentages.
3. **Update site surfaces**:
   - `src/pages/demo.mdx` — add the `/stage` card and mention the 3D stage in
     frontmatter `description`.
   - `src/pages/index.astro` — add Stage as the 7th demo card using
     `/icons/use-case/interactive.svg`, spanning an odd trailing card full-width
     on `md:` (`md:col-span-2 md:px-2`, omitting `md:border-r`).
   - `src/pages/llms.txt.ts` — add `"/stage"` to `DEMOS`.
   - `src/pages/og/[kind]/[slug].png.ts` — add
     `{ slug: "stage", title: "**Stage** over MoQ", art: "icons/use-case/interactive.svg" }`.
   - `src/pages/robotics.astro` and `src/pages/interactive.astro` — add `/stage`
     to `reading`.
   - `scripts/smoke.ts` — add `"/stage"` (and `"moq-stage"` in `DEMOS`).
   - `README.md` — add `@moq/demo-stage` and `/stage` to the demo notes.
4. **Verification**:
   - Run `just ci` cleanly.
   - Verify `/`, `/demo`, `/stage`, `/stage.md`, and `/og/page/stage.png` in
     live build: GLB + `.spz` rendering, live wrist camera texture, anonymous
     teleop lease claim/release, balanced desktop/mobile grid on `/`, zero
     duplicate `<main>`/`<footer>` landmarks, zero console errors, and zero
     transports opened on `/`.
   - Verify `GET /stage` with `Accept: text/markdown` and `GET /stage.md` serve
     clean Markdown.

## Required

- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - consumes `@moq/demo-*` and `@moq/demo-ui` from npm so installing `@moq/demo-stage` from npm cannot split `@moq/demo-ui` across `workspace:*` and npm

## Waiting

- moq-dev/demos: a live Stage producer (on a local GPU host) is publishing
  `stage/bay` and `stage/bay/cam/wrist.hang` on `cdn.kixel.ai/demo`, Stage is
  listed again in `https://demo.moq.dev/demos.json`, and `cdn.kixel.ai/demo`
  permits anonymous viewer teleop publishes under `viewer/stage/bay/*`. Check:
  `curl -fsS https://demo.moq.dev/demos.json | jq -e 'any(.[]; .package == "@moq/demo-stage")'`,
  `curl -fsS https://cdn.kixel.ai/announced/demo | grep -qx 'stage/bay'`,
  `curl -fsS https://cdn.kixel.ai/announced/demo | grep -qx 'stage/bay/cam/wrist.hang'`,
  both `https://cdn.kixel.ai/fetch/demo/stage/bay/manifest` and
  `https://cdn.kixel.ai/fetch/demo/stage/bay/status` return HTTP 200, upstream
  `just stage-remote-smoke https://cdn.kixel.ai/demo` passes anonymous lease
  claim/release, and `bun info @moq/demo-stage version` resolves a published
  version compatible with `package.json`'s `@moq/*` range.

## Closes

- [#460](https://github.com/moq-dev/moq.dev/issues/460)

## Related

- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - sibling `/fleet` demo mount
- [moq-dev/demos#167](https://github.com/moq-dev/demos/pull/167) - unlisted offline Stage from `demo.moq.dev`
