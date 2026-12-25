# [M] Bump moq submodule for CARLA and MoQ Boy anarchy players

## Goal

The `moq` submodule is updated past
[moq-dev/moq#12124](https://github.com/moq-dev/moq/pull/12124),
[#12125](https://github.com/moq-dev/moq/pull/12125), and
[#12129](https://github.com/moq-dev/moq/pull/12129) so `/carla` and `/boy`
embed the shared-control anarchy players with game-like WASD controls, all
three sites (`moq.dev`, `moq.pub`, `moq.watch`) build and work against the
updated `@moq/*` packages, and the `/carla` and `/boy` copy and source links
match the shipped players.

Non-goals: writing new marketing taglines (keep copy factual per `AGENTS.md`)
or fixing player/protocol bugs locally instead of upstream in `moq-dev/moq`.

## Plan

Decided (triage): bundle the `moq` submodule bump with the `/carla` and `/boy`
copy and source-link updates in one quest (rejected: splitting the submodule
bump from the copy fix; a copy-only fix, which would misdescribe the currently
pinned players). All three upstream PRs landed on 2026-12-16, so this quest is
unblocked and ready to start.

Treat this as a site-wide `@moq/*` migration rather than a routine pin bump:
the current `moq` pin (`b8e77d803f`, 2026-11-04) is 1,000+ commits behind
upstream `js/`, touching players across `moq.dev`, `moq.pub`, and `moq.watch`.
Expect `package.json` and `bun.lock` merge overlap with open draft PR
[#348](https://github.com/moq-dev/moq.dev/pull/348).

Steps:

- Advance the `moq` submodule to current `moq-dev/moq` `main` (past `#12124`,
  `#12125`, and `#12129`) and regenerate `bun.lock`.
- Update `package.json` workspaces and dependencies to match the upstream
  layout:
  - Remove deleted workspaces `moq/js/loc`, `moq/js/moq-boy`, and
    `moq/js/pattern`.
  - Add `moq/js/common` (`@moq/common`) and `moq/demo/boy` (`@moq/demo-boy`,
    which replaced `moq/js/moq-boy` and still exports `./element`), plus any
    other newly required upstream workspaces.
  - Replace `@moq/boy` with `@moq/demo-boy` in `package.json` and update
    `src/components/boy.tsx` from `@moq/boy/element` to
    `@moq/demo-boy/element` (checking custom element tag names and attributes).
- Migrate any breaking `@moq/*` API or Vite/worklet changes across
  `src/components/{boy,carla,publish,watch}.tsx`,
  `src/components/huh/demand.test.ts`, `sites/pub/src/main.ts`,
  `sites/watch/src/main.ts`, `astro.config.ts`, `sites/pub/vite.config.ts`,
  `sites/watch/vite.config.ts`, and `env.d.ts` (including updating
  `src/components/watch.tsx` from pre-0.22 `Clock.Milli(100)` and its stale
  `"auto" sizes the buffer from RTT alone` comment to 0.22's `Duration` API or
  arrival-jitter `"auto"` default).
- Update `/carla` and `/boy` copy and links (factual changes only, no new
  taglines):
  - `src/pages/carla.mdx`: replace "One driver holds control at a time;
    releasing it returns the vehicle to autonomy." with accurate shared-control
    anarchy / WASD control copy matching the updated player.
  - `src/pages/boy.mdx`: fix the Web source link
    (`https://github.com/moq-dev/moq/tree/main/js/moq-boy`) to point at
    `demo/boy` (`@moq/demo-boy`), update the stale `moq-lite` crate link
    (`https://docs.rs/moq-lite/`) to `moq-net`
    (`https://doc.moq.dev/lib/rs/moq-net`), and verify the rest of the page
    matches the updated player (anarchy is already described on `boy.mdx` and
    `demo.mdx`).
  - Check `/carla` and `/boy` descriptions on `src/pages/index.astro` and
    `src/pages/demo.mdx` and update only where factual accuracy requires it.
- Verify:
  - Run `just ci` and `just build live` (covering `moq.dev`, `moq.pub`, and
    `moq.watch`).
  - Test all three sites in dev servers (`just dev`, `just dev-pub`,
    `just dev-watch`): confirm `/carla` renders and is compatible with the live
    CARLA worker, `/boy` renders and responds to input, and `/publish`,
    `/watch`, `moq.pub`, and `moq.watch` continue working end-to-end.

## Closes

- [#368](https://github.com/moq-dev/moq.dev/issues/368)
