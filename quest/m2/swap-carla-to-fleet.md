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
  [the demos bump](https://github.com/moq-dev/moq.dev/pull/481) instead
  of folding into `#447`, because `#447` is already unblocked for
  Voice/Cat/Turnstile/media-plugin fixes while `#455` waits on live
  `fleet-worker.service` (rejected: folding `#455` into
  `quest/m1/bump-demos-submodule.md`).

- Decided 2026-12-31 (maintainer, [moq-dev/demos#141](https://github.com/moq-dev/demos/pull/141)
  and [#455](https://github.com/moq-dev/moq.dev/issues/455)): ✅ keep CARLA live
  on `moq.dev` until the Fleet polish quests land, deploy, and ship a bumped
  `@moq/demo-fleet` (rejected: swapping as soon as Fleet was live). The swap
  itself is built and waiting in
  [#497](https://github.com/moq-dev/moq.dev/pull/497).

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
2. Replace `src/components/carla.astro` and `src/pages/carla.mdx`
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
   `@moq/demo-ui`'s `--_*` theme tokens directly).
4. Update site surfaces, redirects, and docs:
   - `src/pages/index.astro:31-36` — demo card: `title: "Fleet"`,
     `icon: "/icons/use-case/robotics.svg"`, `href: "/fleet"`, plain factual body.
   - `src/pages/demo.mdx` — repoint the existing Fleet card from
     `https://demo.moq.dev/fleet` to `/fleet`, and delete the CARLA card.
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
   - `README.md` — update `@moq/demo-carla` and `/carla` references to
     `@moq/demo-fleet` and `/fleet`.
5. Update any still-open sibling quests that reference `/carla`,
   `@moq/demo-carla`, or `src/components/carla.astro`
   (`quest/m2/drop-demos-submodule.md`,
   `quest/m0/smoke-checked-versioned-deploys.md`,
   `quest/m2/browser-latency-lab.md` — repointing `src/components/carla.astro`
   to `src/components/fleet.astro`), and comment on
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

## Waiting

- moq-dev/demos: the Fleet polish quests (`fleet-remove-estop`, `fleet-physics-collision-and-autonomy`, `fleet-visual-overhaul`, `fleet-minimap-and-ui-redesign`) have landed, the updated worker and simulator are deployed to `nixos`, and a bumped `@moq/demo-fleet` is published. Check: none of those four files remain under `quest/m2/` on `moq-dev/demos@main`, `npm view @moq/demo-fleet version` reports `0.2.0` or newer, and `https://cdn.kixel.ai/announced/demo` lists `fleet/status`.

## Closes

- [#455](https://github.com/moq-dev/moq.dev/issues/455)

## Related

- Plain Astro HTML + `<script>` custom-element mounts use the same pattern as
  the existing `/boy`, `/carla`, and `/watch` routes.
- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - switches `@moq/demo-*` from submodule to npm
- [moq-dev/demos#97](https://github.com/moq-dev/demos/pull/97) - upstream Fleet acceptance (closed `moq-dev/demos#21`)
- [moq-dev/demos#89](https://github.com/moq-dev/demos/issues/89) - upstream npm publishing of `@moq/demo-*`
- [moq-dev/demos#100](https://github.com/moq-dev/demos/issues/100) - avoid rendering `<main>` inside `<moq-fleet>` shadow root (matching `moq-dev/demos#85`)
