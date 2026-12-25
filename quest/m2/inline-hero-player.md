# [M] Embed click-to-play moq-watch preview with live latency control and quick-start tabs

## Goal

Visitors on `/` (and `/demo`) can click once to play the live `demo/bbb.hang`
broadcast inline via `<moq-watch>` with zero unsolicited bandwidth on initial
load, toggle the live `delay` budget (`instant`, `100ms`, `auto`, `1s`, `4s`)
while viewing real transport/rendition/playout telemetry from `@moq/watch`, and
copy a synced working snippet in HTML, CLI, Rust, or TypeScript.

Non-goals: auto-connecting WebTransport on page load, modifying `@moq/watch`
locally (any player fixes belong upstream in `moq-dev/moq`), or writing new
marketing taglines (`AGENTS.md`).

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ make the inline
`<moq-watch>` preview opt-in on click and pair it with synced 4-tab quick-start
snippets (`HTML` / `CLI` / `Rust` / `TypeScript`) (rejected: auto-playing live
video on homepage load, which burns relay egress and breaks quiet browsing;
keeping only a static link to `/watch`).

Steps:

- Build a SolidJS component `src/components/live-preview.tsx` (hydrated via
  `client:visible`, connecting to `PUBLIC_RELAY_URL/demo` for `bbb.hang` only
  after an explicit click on a lightweight poster/preview card):
  - Mounts `<moq-watch>` (using `assets("/assets/")`) with live `delay` presets
    (`instant`, `100ms`, `auto`, `1s`, `4s`) and muted default audio toggle.
  - Subscribes to `0.22` `@moq/watch` reactive signals to display live readouts:
    active transport (`WebTransport` vs `WebSocket / qmux`), current playout
    delay target, selected video rendition (codec, resolution, bitrate), and
    playback status (`connecting`/`live`/`offline`/`error`), tearing down cleanly
    via `el.close()` on Stop or unmount.
  - Displays a 4-tab copy-paste snippet switcher beside or below the player:
    - **HTML**: runnable `<script type="module">` (`esm.sh/@moq/watch/element`)
      + `<moq-watch url="https://cdn.moq.dev/demo" name="bbb.hang" delay="...">`
      with `<canvas></canvas>`, updating the `delay` attribute live as the user
      changes the preset.
    - **CLI**: `curl -fsSL https://moq.sh | sh` + `moq --connect https://cdn.moq.dev/demo --broadcast bbb.hang play`.
    - **Rust**: minimal `moq-tokio` + `moq-net` connect/subscribe snippet matching `doc/lib/rs/index.md`.
    - **TypeScript**: minimal `@moq/net` + `@moq/watch` snippet matching `doc/lib/js/watch.md`.
- Embed the component on `src/pages/index.astro` (replacing or upgrading the
  hero code pill band without crowding above-the-fold copy) and ensure SSR
  renders clean code blocks into `dist/index.md` while interactive status UI is
  marked `data-md-ignore`.
- Verify in `just dev` on desktop and mobile (including Safari/WebSocket
  fallback behavior, zero network requests before click, clean close on Stop)
  and run `just ci`.

## Required

- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - upgrades `@moq/watch` to `0.22` (arrival-jitter `"auto"`, `"instant"`, `lookahead`/`stretch`, and live transport/rendition signals)

## Related

- [Fix broken hero snippet, 404 doc links, and stale feature claims](/quest/m1/fix-broken-links-and-claims.md) - immediately fixes the static hero `<moq-watch>` snippet before the inline player lands
- [Streamline homepage CTAs, surface /huh simulations, and add a hero mesh legend](/quest/m1/home-clarity-and-huh-spotlight.md) - cleans up the homepage hero layout
