# [M] Add headless Chromium browser smoke gate to just ci

## Goal

`just ci` runs a fast, deterministic headless Chromium smoke check against the
built `dist/` site (using the pinned Playwright + Chromium already provided by
`flake.nix`) that mechanically proves `VISION.md`'s browser and user-respect
invariants across desktop and mobile viewports:

- Zero `console.error` or uncaught `pageerror` events across core pages (`/`,
  `/demo`, `/huh`, `/boy`, `/carla`, `/voice`, `/watch?project=demo&name=bbb.hang`,
  `/publish`, `/robotics`, `/ai`, `/blog`, `/blog/rind`,
  `/blog/webrtc-is-still-the-problem`).
- Zero horizontal overflow (`scrollWidth <= clientWidth`) and no footer cat /
  nav overlap at desktop (`1280×800`) and mobile (`390×844`) widths.
- **No stolen bandwidth on non-player pages**: `/` and `/huh` open zero
  WebSocket, WebTransport, or relay requests on load (external stats fetches to
  GitHub/Discord may be stubbed locally so tests stay offline and deterministic).
- **No unprompted device capture**: `/voice` makes zero
  `navigator.mediaDevices.getUserMedia` / `getDisplayMedia` calls on load before
  a user click (`/publish` renders a cross-origin `moq.pub` iframe, so the
  smoke test checks that the host page mounts the iframe with zero host-page
  capture calls, while hosted publisher capture-gating stays tested in
  `moq-dev/demos`).
- **Media worklets & WASM assets load cleanly**: requests to `/assets/*.js` and
  `/assets/*.wasm` on demo pages return HTTP 200 with `text/javascript` and
  `application/wasm` Content-Types.
- **Motion toggle works**: flipping `[data-motion-toggle]` applies `.still` on
  `<html>` and pauses active canvas loops / meme videos.

Non-goals: connecting to live production relays (`cdn.kixel.ai`) or testing
real webcam/microphone capture in CI (covered by staging/live smoke in
[/quest/m0/smoke-checked-versioned-deploys.md](/quest/m0/smoke-checked-versioned-deploys.md)
and [/quest/m0/verify-release-embeds-and-media.md](/quest/m0/verify-release-embeds-and-media.md)),
pixel-snapshot golden image maintenance, or requiring Playwright inside root
`node_modules`.

## Hosts

- nix - pinned Playwright and Chromium come from `flake.nix`

## Plan

Decided 2026-12-29 (maintainer): ✅ add a deterministic headless Playwright
browser smoke gate to `just ci` proving zero console/layout errors, valid
`/assets/*` MIME loading, motion-toggle compliance, zero auto-connect on `/`
and `/huh`, and zero pre-click `getUserMedia` on `/voice` (and `/publish`'s
host document) (rejected: keeping browser verification manual via `just dev`;
limiting CI to static `dist/` checks only).

Steps:

- **Wire a clean `just smoke` recipe (`justfile` + `flake.nix`)**:
  - Reuse the nixpkgs-pinned Playwright + Chromium (`PLAYWRIGHT_NODE_PATH` /
    `PLAYWRIGHT_BROWSERS_PATH`) already defined in `flake.nix` (either via a
    small `.#browser` shell or `.#art`, auto-entering it when the env vars are
    unset just like `just cards` does so the default shell stays lean while
    `nix develop --command just ci` works cleanly on `queue-build.yml`).
  - Run `just _smoke` in `just ci` after `_pages` builds `dist/` so it shares
    the already-built `dist/` without triggering a second Astro build.
- **Write `scripts/smoke.ts`**:
  - Start an ephemeral local `Bun.serve` HTTP server on port `0` serving `dist/`
    with accurate Content-Types (`.wasm` → `application/wasm`, `.js` →
    `text/javascript`) so the test never needs `just dev` or a remote Chrome.
  - Intercept external third-party HTTP hosts (`api.github.com`, `discord.com`,
    `cdn.kixel.ai`, `moq.pub`, `moq.watch`, `challenges.cloudflare.com`) via
    `page.route` so tests stay 100% offline, fast, and deterministic.
  - Because `page.route` does not intercept `WebTransport`, inject an
    `addInitScript` that replaces `window.WebSocket` and `window.WebTransport`
    with recording fakes whose connections stay pending (never opening real
    sockets to `cdn.kixel.ai` and never emitting offline network `console.error`
    noise on `/boy` or `/carla`), and spies on `navigator.mediaDevices.getUserMedia`
    and `getDisplayMedia` to record every call on page load.
  - Visit the core page set at desktop (`1280×800`) and mobile (`390×844`):
    - Fail on any `pageerror`, `console.error`, failed same-origin resource
      (status >= 400), horizontal overflow (`scrollWidth > clientWidth + 1`), or
      visible nav/footer-cat overlap.
    - On `/` and `/huh`: assert zero `WebSocket` / `WebTransport` constructions
      and zero requests to relay URLs.
    - On `/voice` (and `/publish`'s host page): assert zero `getUserMedia` /
      `getDisplayMedia` calls before click, and assert `/publish` mounts its
      `iframe[src]` cleanly.
    - On `/boy`, `/carla`, and `/voice`: verify custom elements register and
      any `/assets/*` worklet/wasm fetches return `200` with valid MIME types.
    - On `/` and `/huh`: click `[data-motion-toggle]` and verify `html.still`
      toggles and persists across reload.
- **Update docs**:
  - Update `README.md` (`just smoke` and `just ci` table) and `AGENTS.md` if
    needed so agents know browser invariants are checked mechanically by
    `just smoke` / `just ci`.
- Verify:
  - Temporarily inject a `console.error`, a `WebSocket` call on `/`, and a
    `getUserMedia` call on `/voice` to prove `just smoke` catches each failure,
    then revert.
  - Run `just ci` cleanly on Linux (`queue-build.yml` runner target) and check
    total runtime remains fast (target <15s for the browser smoke stage).

## Related

- [/quest/m0/verify-dist-staging-and-worker.md](/quest/m0/verify-dist-staging-and-worker.md) - static `dist/`, staging parity, and Worker runtime checks
- [/quest/m0/verify-release-embeds-and-media.md](/quest/m0/verify-release-embeds-and-media.md) - live staging/production browser audio/mic check before next release
- [/quest/m1/takumi-announcement-cards.md](/quest/m1/takumi-announcement-cards.md) - removes Playwright dependency from `just cards` (coordinate `flake.nix` Playwright shell)
- [/quest/m2/demo-tos-stream.md](/quest/m2/demo-tos-stream.md) - updates `/watch` smoke URL if `bbb.hang` cuts over to `tos.hang`
