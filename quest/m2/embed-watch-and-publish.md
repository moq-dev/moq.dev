# [S] Embed moq.watch and moq.pub iframes on /watch and /publish

## Goal

`moq.dev/watch` and `moq.dev/publish` dogfood the hosted `moq.watch` and `moq.pub` embeds directly via `<iframe>`, deleting the duplicated local player/publisher wrappers, client-side `highlight.js` embed islands (`src/lib/highlight.ts`), and (coordinated with `/lab`) the duplicated `/try` and broadcast URL modules (`src/lib/broadcast.ts`, `src/lib/try.ts`, `src/lib/try-api.ts`). Existing `/watch?project=<p>&name=<n>` links (with optional `?relay=`, `?cloudflare=`, and `?jwt=`) continue working by forwarding to `${PUBLIC_WATCH_URL}/<p>/<n>`, camera/mic/screen-sharing all work inside `/publish`, browser support error banners stay visible beside both iframes, and both pages' Markdown outputs (`dist/watch.md`, `dist/publish.md`) keep their embed snippets and feature documentation intact.

Non-goals: changing `moq.pub` or `moq.watch` inside `moq-dev/demos`, redirecting `/watch` or `/publish` off `moq.dev`, keeping the old hardcoded 100 ms watch delay override (the embed uses `moq.watch`'s default), or removing `src/lib/robots.ts` (still used by `worker/index.ts` and `scripts/headers.ts`).

## Plan

Decided 2026-12-28 (maintainer): ✅ embed `moq.watch` and `moq.pub` iframes directly on `/watch` and `/publish` instead of maintaining a second copy of the player, publisher, `/try` client, and broadcast URL parser in `moq.dev` (rejected: redirecting `/watch` and `/publish` to `moq.watch`/`moq.pub` and keeping recipes only on `/demo`; keeping native `<moq-watch>`/`<moq-publish>` in `moq.dev` backed by shared `moq-dev/demos` imports).

Steps:

- Before cutting over, confirm both staging (`new.moq.watch`, `new.moq.pub`) and live (`moq.watch`, `moq.pub`) serve `/assets/render-worklet.js` and `/assets/capture-worklet.js` with `content-type: text/javascript` and emit no frame-blocking `X-Frame-Options` or `frame-ancestors` headers.
- Replace `src/components/publish.astro` + `src/components/publish.tsx` with an iframe pointing at `PUBLIC_PUBLISH_URL` (defaulting to `https://moq.pub`) with `allow="camera; microphone; display-capture; autoplay; fullscreen; clipboard-write"`, keeping `<moq-publish-support prop:show="error" />` beside the iframe so unsupported browsers still display a diagnostic banner.
- Replace `src/components/publish-embed.astro` + `src/components/publish-embed.tsx` with a static Astro snippet (no SolidJS hydration, no `highlight.js`) whose documented `allow` attribute includes `display-capture`, matching the embedded `/publish` iframe.
- Replace `src/components/watch.astro` + `src/components/watch.tsx` with a lightweight client script or Solid component that reads `?project=`, `?name=`, `?relay=`, `?cloudflare=`, and `?jwt=` from `location.search`:
  - When `project` or `name` is missing, render the alert with a link to the default public demo stream.
  - Otherwise build `${PUBLIC_WATCH_URL}/${encodeURIComponent(project)}/${name.split("/").map(encodeURIComponent).join("/")}` (forwarding `relay`, `cloudflare`, `jwt` query params) and mount the `<iframe>` (`allow="autoplay; fullscreen"`) plus the broadcast header link and `<moq-watch-support prop:show="error" />`.
- Simplify `src/components/watch-embed.tsx` to render plain `<pre><code>` without `highlight.js`, keeping the build-time `<pre slot="fallback">` in `src/components/watch-embed.astro` so `dist/watch.md` retains the example embed snippet.
- Point `.env.development`'s `PUBLIC_PUBLISH_URL` and `PUBLIC_WATCH_URL` at `https://new.moq.pub` and `https://new.moq.watch` (with a comment noting `http://localhost:5174` / `5173` when developing `demos/sites` locally) so `just dev` renders working iframes out of the box.
- Delete `src/lib/highlight.ts`, move `highlight.js` from `dependencies` to `devDependencies` in `package.json` (still used by `tools/cards/render.ts`, never shipped to browsers), and clean up unused `.hljs-*` CSS rules in `src/layouts/global.css`.
- Clean up `/try` and broadcast modules cleanly with `/lab` and `live-kixel-ai`:
  - If `/lab` has not landed yet, delete `src/lib/broadcast.ts`, `src/lib/broadcast.test.ts`, `src/lib/try.ts`, `src/lib/try-api.ts`, and `src/lib/try-api.test.ts`, and update `/quest/m2/browser-latency-lab.md` (replacing its `src/lib/try.ts` step with a small `POST /v1/try/token` helper or shared import from `demos`) and `/quest/m2/live-kixel-ai.md` (if still present, dropping `src/lib/try.ts` from its steps). Keep `PUBLIC_API_URL` in `.env.*` / `env.d.ts` while `/lab` is planned.
  - If `/lab` has already landed, delete only the files `/lab` does not import.
- Verify:
  - `just ci` passes (`bun test`, `tsc`, `biome`, `astro build`, `check-og`, `check-pages`).
  - Browser check in `just dev` and `bun astro dev --mode staging` on `/publish` (camera, microphone, **screen sharing**, and copy-link), `/watch` (missing params fallback), and `/watch?project=demo&name=bbb.hang` (live audio + video playback and `?relay=` forwarding), confirming zero `highlight.js` in built client JS chunks.

## Waiting

- moq-dev/demos: [moq-dev/demos#32](https://github.com/moq-dev/demos/issues/32) must ship and deploy so `moq.watch` and `moq.pub` serve prebuilt `@moq/{watch,publish}/assets/*` worklets instead of falling back to `index.html`; verify with `curl -fsSI https://new.moq.watch/assets/render-worklet.js` and `curl -fsSI https://new.moq.pub/assets/capture-worklet.js` (and the live hosts before release) returning `content-type: text/javascript`.

## Related

- `/quest/m2/live-kixel-ai.md` - updates `PUBLIC_API_URL`/`PUBLIC_TRY_API` and `src/lib/try.ts` in PR #423
- `/quest/m2/browser-latency-lab.md` - will mint `/try` tokens for `/lab` once the upstream lab package lands
