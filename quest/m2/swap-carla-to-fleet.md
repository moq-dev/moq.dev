# [S] Replace @moq/demo-carla with @moq/demo-fleet on /fleet

## Goal

Replace `@moq/demo-carla` (`<moq-carla>`) with `@moq/demo-fleet` (`<moq-fleet>`)
in `moq.dev`'s workspace and plain-DOM demo mount, cut over the site's
teleoperation route to `/fleet` (with `301` redirects from `/carla` and
`/carla/` to `/fleet`, `/carla.md` to `/fleet.md`, and `/og/page/carla.png` to
`/og/page/fleet.png`), demo cards, OG card (`**Fleet** over MoQ`), and
`/llms.txt` once live `fleet/status` is publishing on `cdn.kixel.ai/demo`, and
remove `demos/carla/web` from `moq.dev`'s workspace so `moq-dev/demos` can
retire `carla/`.

Non-goals: modifying Fleet or CARLA source code inside `demos/` (fix upstream in
`moq-dev/demos` first), retiring `carla/` or `shared/gpu-bridge/src/ffi/carla.rs`
upstream (handled in `moq-dev/demos` after `moq.dev` drops `demos/carla/web`),
or tracing new hand-drawn Fleet SVG artwork here (reuse
`/icons/use-case/robotics.svg` until new Fleet art is traced).

## Plan

Upstream acceptance ([moq-dev/demos#21](https://github.com/moq-dev/demos/issues/21))
is already closed via [moq-dev/demos#97](https://github.com/moq-dev/demos/pull/97)
(`f4f09341`, merged 2026-12-29), which merged `@moq/demo-fleet` and
`moq-fleet-worker`, but `fleet-worker.service` is not yet running
(`cdn.kixel.ai/announced/demo` currently publishes only
`carla/truck1/front.hang` and `carla/truck2/front.hang`, while
`cdn.kixel.ai/fetch/demo/fleet/status/status` returns 404).

Settled decisions:

- Decided 2026-12-29 (maintainer, [#455](https://github.com/moq-dev/moq.dev/issues/455)):
  ✅ move `/carla` → `/fleet` with `301` redirects in `public/_redirects` for
  `/carla`, `/carla/`, and `/carla.md` → `/fleet` / `/fleet.md` (matching
  `/source` and `/issues`), gated on live `fleet/status` announcing on
  `cdn.kixel.ai/demo` (rejected: dropping `/carla` with 404; cutting over
  staging while `fleet/status` is offline).
- Decided 2026-12-29 (maintainer, [#455](https://github.com/moq-dev/moq.dev/issues/455)):
  ✅ use plain heading `"Fleet"` (OG title `"**Fleet** over MoQ"`) and
  `/icons/use-case/robotics.svg` until new hand-drawn Fleet SVG art is traced
  (rejected: heading `"MoQ Fleet"`; reusing `/demo/carla.svg`).
- Decided 2026-12-29 (triage): ✅ keep this as a separate quest sequenced after
  [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md) instead
  of folding into `#447`, because `#447` is already unblocked for
  Voice/Cat/Turnstile/media-plugin fixes while `#455` waits on live
  `fleet-worker.service` (rejected: folding `#455` into
  `quest/m1/bump-demos-submodule.md`).

Steps:

1. Swap `"demos/carla/web"` and `"@moq/demo-carla": "workspace:*"` in
   `package.json:9,14` for `"demos/fleet/web"` and
   `"@moq/demo-fleet": "workspace:*"`. Bump the `demos` submodule to include any
   upstream Fleet fixes (including
   [moq-dev/demos#100](https://github.com/moq-dev/demos/issues/100) once landed
   so `<moq-fleet>` renders no nested `<main>` landmark inside its shadow root),
   regenerate `bun.lock`, and keep single-version resolution in
   `src/lib/package-versions.test.ts` across all `@moq/*` packages (`@moq/clock`,
   `@moq/json`, `@moq/net`, `@moq/signals`, `@moq/watch`) and `zod`.
2. Replace `src/components/carla.astro` (and `src/components/carla.tsx` if not
   yet deleted by `quest/m1/plain-dom-demo-mounts.md`) and `src/pages/carla.mdx`
   with a plain-DOM `src/components/fleet.astro` (calling `assets("/assets/")`
   from `@moq/watch` before importing `@moq/demo-fleet/element` and
   `@moq/watch/support/element`, rendering
   `<moq-fleet url={new URL("/demo", import.meta.env.PUBLIC_RELAY_URL).href}></moq-fleet>`
   beside `<moq-watch-support show="error">`) and `src/pages/fleet.mdx` (plain
   heading `"Fleet"`, `cover: /og/page/fleet.png`, factual copy grounded in
   `demos/fleet/README.md`: 16 cars, warehouse robots, and drones in Godot 4,
   on-demand SD/HD cameras that render and encode only while watched, exclusive
   anonymous control leases, and link to
   `https://github.com/moq-dev/demos/tree/main/fleet`).
3. Delete the `moq-carla { ... }` shadow-DOM override block in
   `src/layouts/global.css:342-354` (`demos/fleet/web/src/style.css` reads
   `@moq-demos/ui`'s `--_*` theme tokens directly).
4. Update site surfaces, redirects, and docs:
   - `src/pages/index.astro:31-36` — demo card: `title: "Fleet"`,
     `icon: "/icons/use-case/robotics.svg"`, `href: "/fleet"`, plain factual body.
   - `src/pages/demo.mdx:4,24-30` — page description and Fleet card with
     `/icons/use-case/robotics.svg`, `alt="Fleet"`, heading `"Fleet"`, and plain
     factual copy.
   - `src/pages/interactive.astro:84` — update `"/carla"` to `"/fleet"` with a
     plain label (such as `"Drive Fleet"`).
   - `src/pages/robotics.astro:82-86` — add `/fleet` to the `reading` list (or
     demo link) if helpful.
   - `src/pages/llms.txt.ts:5` — change `"/carla"` to `"/fleet"` in `DEMOS`.
   - `src/pages/og/[kind]/[slug].png.ts:15` — replace the `carla` entry with
     `{ slug: "fleet", title: "**Fleet** over MoQ", art: "icons/use-case/robotics.svg" }`.
   - `public/_redirects` — add `301` redirects matching `/source`, `/issues`,
     and retired OG images (`public/_redirects:1-17,29-34`): `/carla /fleet 301`,
     `/carla/ /fleet 301`, `/carla.md /fleet.md 301`, and
     `/og/page/carla.png /og/page/fleet.png 301` (covering HTML, trailing-slash,
     explicit `.md`, Worker `Accept: text/markdown` negotiation, and cached
     social link previews).
   - `src/components/fanout/map.ts:43` and `src/lib/og/mesh.ts:38` — update
     decorative `carla-sim` / `demo/carla.svg` entries to `fleet-sim` /
     `icons/use-case/robotics.svg`, and delete unused `public/demo/carla.svg`.
   - `VISION.md:9,20` and `README.md:7,109` — update `/carla` and
     `@moq/demo-carla` references to `/fleet` and `@moq/demo-fleet`.
5. Update any still-open sibling quests that reference `/carla`,
   `@moq/demo-carla`, or `src/components/carla.{tsx,astro}`
   (`quest/m2/drop-demos-submodule.md`, `quest/m0/browser-smoke-ci.md`,
   `quest/m0/smoke-checked-versioned-deploys.md`,
   `quest/m2/browser-latency-lab.md` — repointing `src/components/carla.tsx` /
   `carla.astro` to `src/components/fleet.astro` — and
   `quest/m1/plain-dom-demo-mounts.md` if still open), and comment on
   [moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) so npm
   publishing targets `@moq/demo-fleet` instead of `@moq/demo-carla`.
6. Verification:
   - Run `just ci` and confirm `src/lib/package-versions.test.ts` passes.
   - Check `/`, `/demo`, `/fleet`, `/fleet.md`, and `/og/page/fleet.png` in
     `NO_OPEN=1 just dev --port 0 --mode live` and `just prod`, confirming live
     `<moq-fleet>` connects cleanly to `cdn.kixel.ai/demo` and triggers zero
     nested `<main>` axe landmark violations (tracking
     [moq-dev/demos#100](https://github.com/moq-dev/demos/issues/100)).
   - Verify `/carla`, `/carla/`, `/carla.md`, `/og/page/carla.png`, and
     `GET /carla` with `Accept: text/markdown` return `301` redirects to
     `/fleet`, `/fleet.md`, and `/og/page/fleet.png` via `wrangler dev` or
     Worker tests.

## Required

- [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md) - advances `demos/` onto `moq-dev/demos@main` (where `demos/fleet/web`, `@moq-demos/ui/vite-plugin-moq-assets`, and `@theme static` exist)

## Waiting

- moq-dev/demos: live `moq-fleet-worker` (`fleet-worker.service`) is running and publishing `fleet/status` on `cdn.kixel.ai/demo`. Check: `curl -fsS https://cdn.kixel.ai/announced/demo | grep -qx 'fleet/status'` and `curl -fsS https://cdn.kixel.ai/fetch/demo/fleet/status/status` returns HTTP 200 Fleet status JSON.

## Closes

- [#455](https://github.com/moq-dev/moq.dev/issues/455)

## Related

- [/quest/m1/plain-dom-demo-mounts.md](/quest/m1/plain-dom-demo-mounts.md) - plain-DOM custom-element mount pattern
- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - switches `@moq/demo-*` from submodule to npm
- [/quest/m0/browser-smoke-ci.md](/quest/m0/browser-smoke-ci.md) - smoke-tests demo routes
- [/quest/m0/smoke-checked-versioned-deploys.md](/quest/m0/smoke-checked-versioned-deploys.md) - checks deployed demo routes
- [moq-dev/demos#97](https://github.com/moq-dev/demos/pull/97) - upstream Fleet acceptance (closed `moq-dev/demos#21`)
- [moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) - upstream npm publishing of `@moq/demo-*`
- [moq-dev/demos#100](https://github.com/moq-dev/demos/issues/100) - avoid rendering `<main>` inside `<moq-fleet>` shadow root (matching `moq-dev/demos#85`)
