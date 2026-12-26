# [S] Fix moq.pub, moq.watch, and /publish demo UX bugs

## Goal

Visitors trying anonymous publishing or watching on `moq.pub`, `moq.watch`, or
`moq.dev`'s demo pages no longer lose their live broadcast when clicking the
share link, are not hit with an unsolicited camera prompt or partial-support
banner noise on `/publish`, get working iOS Safari inline playback and viewport
sizing, and see clear loading/error states instead of bare `textContent` dumps.

Non-goals: modifying upstream `@moq/*` support elements or browser-capability
detection (like `AudioWorkletNode` checks, which belong in `moq-dev/moq`),
adding custom HTTP status taxonomies, client-side JWT expiry decoding/countdowns,
or social OG unfurl cards on bare-bones `moq.pub`/`moq.watch`, or changing the
per-environment try API wire-shape policy owned by
`/quest/m2/staging-kixel-wtf.md` and `/quest/m2/live-kixel-ai.md`.

## Plan

Decided 2026-12-26 (W8-P7 prune & decide):
- ✅ Remove `prop:source="camera"` from `src/components/publish.tsx` so
  `/publish` lets the visitor pick Camera, Screen, or File before requesting
  permissions, matching `sites/pub/src/main.ts` (rejected: auto-prompting for
  camera/mic on page load).
- ✅ Switch `<moq-*-support>` from `prop:show="always"` to `prop:show="error"`
  in `src/components/publish.tsx`, `src/components/watch.tsx`,
  `src/components/boy.tsx`, and `src/components/carla.tsx` (rejected: showing
  yellow partial-support banners on working demos).
- ✅ Trim `try-flow-ux-and-fallbacks` down to real broken-demo UX bugs, cutting
  `AudioWorkletNode` pre-checks, bare-bones site support banners/OG cards,
  route-specific error taxonomies, client-side JWT `exp` decoding/timers, and
  `<h1>`/`<center>` heading pedantry (rejected: over-hardening bare-bones demo
  shells with ceremony that belongs upstream or isn't worth maintaining).

Steps:

- **Fix share-link broadcast loss, link styling, and copy button on `moq.pub`**
  (`sites/pub/index.html`, `sites/pub/src/main.ts`):
  - Style anchor links explicitly in `sites/pub/index.html` (`#7aa2f7`, matching
    `sites/watch/index.html`).
  - Open `"Watch link (share this)"` with `target="_blank" rel="noopener noreferrer"`
    so clicking it does not navigate the publisher tab away and kill the live
    broadcast.
  - Add a simple one-click Copy button beside the share link with brief guidance
    to share that link instead of the address bar (which carries `?jwt=`).
- **Fix `/publish` unsolicited camera prompt, iOS fullscreen, and demo banner noise**
  (`src/components/publish.tsx`, `src/components/watch.tsx`,
  `src/components/boy.tsx`, `src/components/carla.tsx`):
  - Remove `prop:source="camera"` in `src/components/publish.tsx` so the user
    picks a source before triggering a browser permission prompt.
  - Add `playsinline` to `<video autoplay muted playsinline />` in
    `src/components/publish.tsx` (matching `sites/pub/src/main.ts`) so iOS
    Safari does not force native fullscreen and hide `<moq-publish-ui>` controls.
  - Switch `<moq-*-support>` from `prop:show="always"` to `prop:show="error"`
    across `publish.tsx`, `watch.tsx`, `boy.tsx`, and `carla.tsx`.
- **Fix mobile viewport clipping and bare error/loading screens on `moq.pub` and `moq.watch`**
  (`sites/watch/index.html`, `sites/pub/src/main.ts`, `sites/watch/src/main.ts`):
  - Switch `sites/watch/index.html` from `max-height: 100vh` to
    `max-height: 100dvh` (keeping `100vh` as fallback) so mobile Safari's
    address bar does not clip bottom controls.
  - Show a simple loading message in `sites/watch/src/main.ts` while
    `Try.watch()` fetches the subscribe token instead of a blank screen, and
    replace bare `document.body.textContent = ...` failures in `sites/pub` and
    `sites/watch` with a styled error block offering Retry / "Start a new
    broadcast" (on `moq.pub`) or links to `/demo/bbb.hang` and `moq.pub` (on
    `moq.watch`).
- **Verify**:
  - Run `just ci`, then test in `just dev`, `just dev-pub`, and `just dev-watch`
    on desktop and mobile viewports: `/publish` waits for source selection,
    clicking the share link on `moq.pub` opens a new tab without killing the
    broadcast, Copy works, mobile watch controls aren't clipped, and simulated
    mint failure renders the styled error view.

## Related

- [Point staging links and endpoints from moq.wtf to kixel.wtf](/quest/m2/staging-kixel-wtf.md) - selects try API wire shape per environment at build time
- [Point live links and API from moq.pro to kixel.ai](/quest/m2/live-kixel-ai.md) - switches live try API to `api.kixel.ai`
- [Update /demo, /watch, and /publish recipes to 0.22](/quest/m1/update-demo-and-embed-recipes.md) - covers `?cloudflare=` and `/demo` icons
- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - updates `src/pages/boy.mdx` links
