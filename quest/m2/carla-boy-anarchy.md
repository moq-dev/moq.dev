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
pinned players). All three upstream player PRs landed on 2026-12-16; the bump
still needs `@moq/demo-boy` to export `./element` upstream and the `/voice`
telemetry decision under `## Waiting`.

Treat this as a site-wide `@moq/*` migration rather than a routine pin bump:
the current `moq` pin (`b8e77d803f`, 2026-11-04) is 1,000+ commits behind
upstream `js/`, touching players across `moq.dev`, `moq.pub`, `moq.watch`, and
the restored `/voice` demo and Worker token signer (`#348`).

Steps:

- Advance the `moq` submodule to current `moq-dev/moq` `main` (past `#12124`,
  `#12125`, and `#12129`) and regenerate `bun.lock`.
- Update `package.json` workspaces and dependencies to match the upstream
  layout:
  - Remove deleted workspaces `moq/js/loc`, `moq/js/moq-boy`, and
    `moq/js/pattern`.
  - Add `moq/js/common` (`@moq/common`) and `moq/demo/boy` (`@moq/demo-boy`,
    which replaced `moq/js/moq-boy`), plus any other newly required upstream
    workspaces.
  - Because `moq/demo/boy/package.json` currently has no `exports` field
    (unlike `moq/demo/carla/web/package.json`), first add
    `"exports": { "./element": "./src/element.ts" }` upstream in `moq-dev/moq`
    (per `AGENTS.md`), then bump the submodule past that commit, replace
    `@moq/boy` with `@moq/demo-boy` in `package.json`, and update
    `src/components/boy.tsx` from `@moq/boy/element` to `@moq/demo-boy/element`
    (checking custom element tag names and attributes).
- Migrate any breaking `@moq/*` API or Vite/worklet changes across
  `src/components/{boy,carla,publish,watch}.tsx`,
  `src/components/voice-demo.tsx`, `src/components/voice/call.ts`,
  `worker/voice.ts`, `worker/voice.test.ts`,
  `src/components/huh/demand.test.ts`, `sites/pub/src/main.ts`,
  `sites/watch/src/main.ts`, `astro.config.ts`, `sites/pub/vite.config.ts`,
  `sites/watch/vite.config.ts`, and `env.d.ts`:
  - `src/components/watch.tsx`: migrate from pre-0.22 `Clock.Milli(100)` and its
    stale `"auto" sizes the buffer from RTT alone` comment to 0.22's
    `Clock.Duration` API or arrival-jitter `"auto"` default.
  - `src/components/voice-demo.tsx` and `src/components/voice/call.ts`:
    - Replace `prop:invisible={true}` (throws in 0.22) with `prop:visible="never"`.
    - Replace `prop:capture="release"` with `prop:idle="release"`.
    - Replace `prop:buffer={Clock.Milli(30_000)}` with
      `prop:lookahead={Clock.Duration.secs(30)}` and `prop:delay={Clock.Milli(100)}`
      with `prop:delay={Clock.Duration.millis(100)}`.
    - Replace `Clock.sleep(Clock.Nano.fromMilli(Clock.Milli(backoff)), ...)`
      with `Clock.sleep(Clock.Duration.millis(backoff), ...)`.
    - Replace `el.broadcast.net` with `el.broadcast.out.active` and
      `broadcast.createTrack(RTVI_TRACK, { compress: true })` with
      `{ compression: "deflate" }`.
    - Adapt `el.audio.out.timestamp` / `buffered` reads from numeric `Milli` to
      `Clock.Duration` (`.asMillis()`).
    - Replace `el.audio.arrivals()` (deleted in
      [moq-dev/moq#8461](https://github.com/moq-dev/moq/pull/8461)) per the
      settled `## Waiting` decision below.
  - `worker/voice.ts` and `worker/voice.test.ts`:
    - `0.22` `@moq/auth` `Auth.Key.sign` strictly refuses both `/**` wildcards
      and `exp:` (`ClaimsFieldsSchema` in `moq/js/auth/src/claims.ts:95–115`).
      Pass bare prefixes (`[Voice.caller(id)]`, `[Voice.agent(id), Voice.STATUS]`,
      which `Key.sign` serializes onto the wire in the backwards-compatible
      form) and `expires:` instead of `exp:`.
    - Update `worker/voice.test.ts` assertions from legacy wire keys `put`/`get`
      to `0.22`'s `publish`/`subscribe` claims.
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
    CARLA worker, `/boy` renders and responds to input, `/voice` connects to
    status and mints valid `0.22` tokens, and `/publish`, `/watch`, `moq.pub`,
    and `moq.watch` continue working end-to-end.

## Waiting

- Maintainer: `src/components/voice-demo.tsx:542` calls `el.audio.arrivals()`
  to feed per-frame reply arrivals and gaps into `/voice`'s `CallLog` word
  underlines, but `Audio.Decoder.arrivals()` was deleted in
  [moq-dev/moq#8461](https://github.com/moq-dev/moq/pull/8461). How should the
  0.22 submodule bump handle `/voice`'s reply arrival telemetry?
  - Adapt `voice-demo.tsx` and `call.ts` to read `el.audio.out.stats` (`arrival`, `skips`, `underruns`, `stalls`, `late`) alongside the existing `el.audio.out.buffered` signal (Recommended) - avoids adding a second upstream `@moq/watch` API change on top of exporting `./element` from `@moq/demo-boy`, at the cost of losing exact per-frame gap ranges (`CallLog.gap(media, duration, at)`) because `stats.arrival` only reports the newest frame
  - Re-expose a per-frame arrival/gap stream upstream in `moq-dev/moq` first - keeps exact per-packet gap telemetry in `/voice`'s `CallLog`, at the cost of blocking the 0.22 submodule bump until an upstream `@moq/watch` API addition lands

## Closes

- [#368](https://github.com/moq-dev/moq.dev/issues/368)

## Related

- [Fix deleted moq-e2ee, Whisper, HLS, and /demo live-export drift](/quest/m1/fix-e2ee-and-live-accuracy-drift.md) - replaces the unpublished `docs.rs/moq-boy/` link on `/boy`
- [Verify doc links, web-component snippets, and recipes in CI](/quest/m2/mechanize-doc-link-and-snippet-checks.md) - runs against `./moq` once this submodule bump lands
