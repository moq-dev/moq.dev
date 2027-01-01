# [S] Replace @moq/demo-carla with @moq/demo-fleet on /fleet

## Goal

Replace `@moq/demo-carla` (`<moq-carla>`) with `@moq/demo-fleet` (`<moq-fleet>`)
in `moq.dev`'s workspace and plain-DOM demo mount, cut over the site's
teleoperation route to `/fleet` (with `301` redirects from `/carla` and
`/carla/` to `/fleet`, `/carla.md` to `/fleet.md`, and `/og/page/carla.png` to
`/og/page/fleet.png`), demo cards, OG card (`**Fleet** over MoQ`), and
`/llms.txt`, and remove `demos/carla/web` from `moq.dev`'s workspace so
`moq-dev/demos` can retire `carla/` and
[/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) can drop
the `demos` git submodule.

Non-goals: modifying Fleet or CARLA source code inside `demos/` (fix upstream in
`moq-dev/demos` first), dropping the `demos` submodule in the same PR (handled
immediately after in
[/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md)),
retiring `carla/` or `shared/gpu-bridge/src/ffi/carla.rs` upstream (handled in
`moq-dev/demos` after `moq.dev` drops `demos/carla/web`), or tracing new
hand-drawn Fleet SVG artwork here (reuse `/icons/use-case/robotics.svg` until
new Fleet art is traced).

## Plan

`fleet-worker.service` is already live on `cdn.kixel.ai/demo` (`fleet/status`
and 16 `fleet/*` agents announced), and the cutover itself is built and waiting
in draft PR [#497](https://github.com/moq-dev/moq.dev/pull/497). Three of the
four upstream Fleet polish quests (`fleet-remove-estop`,
`fleet-physics-collision-and-autonomy`, `fleet-visual-overhaul`) have already
landed and `@moq/demo-fleet@0.2.0` is published; only
`fleet-minimap-and-ui-redesign` (`moq-dev/demos#174`) remains before the final
post-`0.2.0` `@moq/demo-fleet` release.

This quest stays in `m2` while PR `#497` holds the `quest/m2/swap-carla-to-fleet`
claim branch.

Settled decisions:

- Decided 2026-12-29 (maintainer, [#455](https://github.com/moq-dev/moq.dev/issues/455)):
  ✅ move `/carla` → `/fleet` with `301` redirects in `public/_redirects` for
  `/carla`, `/carla/`, and `/carla.md` → `/fleet` / `/fleet.md` (matching
  `/source` and `/issues`), plus `/og/page/carla.png` → `/og/page/fleet.png`
  (rejected: dropping `/carla` with 404; cutting over staging while
  `fleet/status` was offline).
- Decided 2026-12-29 (maintainer, [#455](https://github.com/moq-dev/moq.dev/issues/455)):
  ✅ use plain heading `"Fleet"` (OG title `"**Fleet** over MoQ"`) and
  `/icons/use-case/robotics.svg` until new hand-drawn Fleet SVG art is traced
  (rejected: heading `"MoQ Fleet"`; reusing `/demo/carla.svg`).
- Decided 2026-12-31 (maintainer, [moq-dev/demos#141](https://github.com/moq-dev/demos/pull/141)
  and [#455](https://github.com/moq-dev/moq.dev/issues/455)): ✅ keep CARLA live
  on `moq.dev` until the Fleet polish wave lands, deploys to `nixos`, and ships
  a bumped `@moq/demo-fleet` (rejected: swapping as soon as Fleet was live).
- Decided 2027-01-01 (maintainer, backlog audit `/quest-plan`): ✅ keep this
  separate from [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md)
  so draft PR `#497` lands cleanly without growing scope, and tighten the wait
  from `>= 0.2.0` (which became vacuously true once `0.2.0` published before
  `fleet-minimap-and-ui-redesign` landed) to require `fleet-minimap-and-ui-redesign`
  landed plus a post-`0.2.0` `@moq/demo-fleet` release (rejected: merging into
  one combined npm-only PR; leaving the stale `>= 0.2.0` check).

Steps (continuing draft PR [#497](https://github.com/moq-dev/moq.dev/pull/497)):

1. Merge `origin/main` into `quest/m2/swap-carla-to-fleet`, bump the `demos`
   submodule past `fleet-minimap-and-ui-redesign`, regenerate `bun.lock`, and
   keep single-version resolution in `src/lib/package-versions.test.ts` across
   all `@moq/*` packages and `zod`.
2. Verify the cutover surfaces already drafted in `#497`:
   - `package.json`: `"demos/fleet/web"` and `"@moq/demo-fleet": "workspace:*"`
     replacing `carla`.
   - `src/components/fleet.astro` + `src/pages/fleet.mdx` replacing `carla`,
     calling `assets("/assets/")` from `@moq/watch` before importing
     `@moq/demo-fleet/element` and `@moq/watch/support/element`, and deleting
     the `moq-carla` shadow-DOM override in `src/layouts/global.css`.
   - `src/pages/index.astro`, `src/pages/demo.mdx` (repoint Fleet card from
     `https://demo.moq.dev/fleet` to `/fleet` and remove the CARLA card),
     `src/pages/interactive.astro`, `src/pages/robotics.astro`,
     `src/pages/llms.txt.ts`, `src/pages/og/[kind]/[slug].png.ts`,
     `public/_redirects` (`/carla`, `/carla/`, `/carla.md`,
     `/og/page/carla.png` → `301` to `/fleet` equivalents),
     `src/components/fanout/map.ts`, `src/lib/og/mesh.ts`, delete
     `public/demo/carla.svg`, update `scripts/smoke.ts`, and update `README.md`.
3. Verification:
   - Run `just ci` and confirm `src/lib/package-versions.test.ts` and Chromium
     smoke pass.
   - Check `/`, `/demo`, `/fleet`, `/fleet.md`, and `/og/page/fleet.png` in
     live build via local Wrangler against `cdn.kixel.ai/demo`, confirming live
     `<moq-fleet>` connects cleanly at desktop and mobile widths with zero axe
     landmark violations.
   - Verify `/carla`, `/carla/`, `/carla.md`, `/og/page/carla.png`, and
     `GET /carla` with `Accept: text/markdown` return `301` redirects to
     `/fleet`, `/fleet.md`, and `/og/page/fleet.png`.
   - Keep [#499](https://github.com/moq-dev/moq.dev/issues/499) open as the
     post-release reminder to try `/fleet` on `moq.dev` and announce it.

## Waiting

- moq-dev/demos: the remaining Fleet polish quest (`fleet-minimap-and-ui-redesign`,
  in progress in [moq-dev/demos#174](https://github.com/moq-dev/demos/pull/174))
  has landed, the updated worker and simulator are deployed to `nixos`, and a
  post-`0.2.0` `@moq/demo-fleet` release is published to npm. Check:
  `quest/m2/fleet-minimap-and-ui-redesign.md` is gone on `moq-dev/demos@main`,
  `bun info @moq/demo-fleet version` reports a version strictly newer than
  `0.2.0`, and `curl -fsS https://cdn.kixel.ai/announced/demo | grep -qx 'fleet/status'`
  succeeds.

## Closes

- [#455](https://github.com/moq-dev/moq.dev/issues/455)

## Related

- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - drops the `demos` submodule immediately after this lands
- [#499](https://github.com/moq-dev/moq.dev/issues/499) - post-release reminder to try `/fleet` on `moq.dev` and announce it
- [moq-dev/demos#97](https://github.com/moq-dev/demos/pull/97) - upstream Fleet acceptance
- [moq-dev/demos#174](https://github.com/moq-dev/demos/pull/174) - remaining Fleet minimap & UI redesign PR
