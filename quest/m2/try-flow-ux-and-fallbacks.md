# [M] Harden moq.pub, moq.watch, and /publish anonymous flows and fallbacks

## Goal

An outsider trying anonymous publishing or watching on `moq.pub`, `moq.watch`, or
`moq.dev`'s `/publish` and `/watch` pages gets clear browser-capability feedback on
unsupported engines, safe and consistent share-link controls, actionable
credential-expiry and network error recovery, and working mobile viewport and social
metadata instead of blank screens, raw exceptions, or silent dead ends.

Non-goals: modifying upstream `@moq/publish` or `@moq/watch` internals (those belong
in `moq-dev/moq`), changing the per-environment try API wire-shape policy owned by
`/quest/m2/staging-kixel-wtf.md` and `/quest/m2/live-kixel-ai.md`, changing `/publish`
camera autostart or demo support-banner visibility
(`/quest/m2/demo-support-banners-and-auto-camera.md`), or adding new marketing copy.

## Plan

- **Mount browser capability banners on `moq.pub` and `moq.watch`**:
  - Import and mount `@moq/publish/support/element` (`<moq-publish-support show="error">`)
    in `sites/pub/src/main.ts` and `@moq/watch/support/element`
    (`<moq-watch-support show="error">`) in `sites/watch/src/main.ts` using plain DOM
    `setAttribute("show", "error")` (not Solid `prop:` syntax), styled for the
    `#0f172a` shell. Explain missing WebCodecs (`VideoEncoder`/`VideoDecoder`) or
    audio capture support.
  - On `moq.watch`, also check for `AudioWorkletNode` before mounting the player.
    The pinned watch banner checks `AudioContext` and `AudioBufferSourceNode`,
    but the audio decoder needs a worklet. If it is unavailable, explain that
    audio playback requires a browser with AudioWorklet support on a secure origin.
- **Fix share-link navigation loss, focus styling, and copying on `moq.pub`** (`sites/pub/index.html`, `sites/pub/src/main.ts`):
  - Style anchor links explicitly in `sites/pub/index.html` (matching
    `sites/watch/index.html`'s `#7aa2f7` link styling and adding visible
    `:focus-visible` outlines).
  - Open `"Watch link (share this)"` with `target="_blank" rel="noopener noreferrer"`
    so clicking it does not navigate the publisher tab away and kill the live broadcast.
  - Add a one-click Copy share-link button with a clipboard-failure fallback (inline
    selectable URL and status message) and plain guidance to share that link rather
    than copying the address bar (which contains the `?jwt=` publish token).
- **Replace raw error dumps and handle credential expiry across the anonymous flow**
  (`sites/lib/try.ts`, `sites/lib/try.test.ts`, `src/lib/try.ts`, `sites/pub/src/main.ts`,
  `sites/watch/src/main.ts`, `src/components/publish.tsx`, `src/components/watch.tsx`):
  - Classify HTTP and network errors by route (`token` vs `watch`) as well as status
    in `sites/lib/try.ts` instead of collapsing every non-2xx response into
    `"Try credentials refused (STATUS)."` and leaking raw `"Failed to fetch"`:
    separate offline/network failure, `404` on `watch` (broadcast not found or
    expired) vs `404` on `token` (credential service unavailable), `429` (rate limited,
    retry shortly), `401`/`403` (token rejected or expired), and `5xx` (credential
    service unavailable).
  - Replace bare `document.body.textContent = ...` error output in `sites/pub/src/main.ts`
    and `sites/watch/src/main.ts` with a styled `<main>` alert view (`role="alert"`,
    plain explanation, **Retry** button, **"Start a new broadcast"** action on
    `moq.pub`, and fallback links to `moq.watch/demo/bbb.hang` and `moq.pub` on
    `moq.watch`).
  - Show a loading state in `sites/watch/src/main.ts` while `Try.watch()` fetches the
    subscribe token instead of a blank `#0f172a` screen, and wrap `usage()` in `<main>`
    with an `<h1>`.
  - Keep `expiresAt` through `sites/pub/src/main.ts` and `src/lib/try.ts`, reading
    whatever normalized expiry `sites/lib/try.ts` returns for the build's selected
    wire shape (no runtime wire-shape sniffing). Show a subtle remaining-time or
    pre-expiry notice for active anonymous sessions. For default platform `/try/*`
    broadcasts with neither `?relay=` nor `?cloudflare=` set, when a visitor opens
    `moq.pub/try/<id>.hang` without `?jwt=` or with an expired JWT (decoded `exp`
    check before mounting), prompt to **"Start a new broadcast"** instead of mounting
    `<moq-publish>` with a missing or dead credential.
  - Add a **Retry** action inside `<ErrorBoundary>` in `src/components/publish.tsx`
    and `src/components/watch.tsx`, and show explicit copy feedback / fallback when
    `navigator.clipboard.writeText` rejects in `src/components/publish.tsx`.
- **Fix mobile Safari playback, viewport clipping, social metadata, and heading structure**:
  - Add `playsinline` to `<video autoplay muted playsinline />` in
    `src/components/publish.tsx` (matching `sites/pub/src/main.ts`) so iOS Safari does
    not force native fullscreen and hide `<moq-publish-ui>` controls.
  - Switch `sites/watch/index.html` from `max-height: 100vh` to `max-height: 100dvh`
    (keeping `100vh` as fallback) so mobile Safari's address bar does not clip bottom
    controls.
  - Add Open Graph, Twitter Card, `theme-color` (`#0f172a`), and PNG `apple-touch-icon`
    metadata to `sites/pub/index.html` and `sites/watch/index.html` so shared
    `moq.watch/try/...` links unfurl cleanly instead of rendering bare URLs.
  - Add an `<h1>` heading to `src/pages/publish.mdx`, `src/pages/watch.mdx`, and
    `src/pages/boy.mdx` (and replace deprecated `<center>` in `boy.mdx`) so pages do
    not start at `<h3>` or `<h2>`.
- **Verify**:
  - Add unit tests in `sites/lib/try.test.ts` covering route-aware error
    classification (`watch` 404 vs `token` 404, 429, 401/403, 5xx, network failure)
    and JWT `exp` expiry detection plus custom `?relay=`/`?cloudflare=` bypass.
  - Run `just ci`, then test in `just dev`, `just dev-pub`, and `just dev-watch` on
    desktop and mobile viewports: fresh publish + copy share link + open viewer in a
    second tab, reload with missing/expired `?jwt=` (both default `/try/*` and with
    `?relay=`), simulated `/try/*` failures, and capability banner rendering.
    Verify the watch message with only `AudioWorkletNode` missing.

## Related

- [Decide /publish camera autostart and demo support-banner verbosity](/quest/m2/demo-support-banners-and-auto-camera.md) - optional UX decisions split out so this quest can start immediately
- [Point staging links and endpoints from moq.wtf to kixel.wtf](/quest/m2/staging-kixel-wtf.md) - selects try API wire shape per environment at build time
- [Point live links and API from moq.pro to kixel.ai](/quest/m2/live-kixel-ai.md) - switches live try API to `api.kixel.ai`
- [Update /demo and embed recipes to current moq packages and CLI](/quest/m1/update-demo-and-embed-recipes.md) - covers `?cloudflare=draft-16` and `/demo` icons
- [Fix /boy and /carla pages and bump moq submodule](/quest/m2/carla-boy-anarchy.md) - updates `src/pages/boy.mdx` links
