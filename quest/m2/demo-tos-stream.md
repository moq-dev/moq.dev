# [XS] Switch live demo stream from bbb.hang to tos.hang

## Goal

Switch every live demo link, fallback link, `<moq-watch>` snippet, and CLI/GStreamer/README recipe on `moq.dev` from `demo/bbb.hang` to `demo/tos.hang` once `demo/tos.hang` is live on `cdn.kixel.ai`, leaving frozen blog posts, test fixtures, decorative fanout/OG art, and historical social cards untouched.

Non-goals: editing published blog posts (`src/pages/blog/update-00.mdx`, `open-for-business.mdx`, `moqbs.mdx`, `first-cdn.mdx` — frozen snapshots per `VISION.md`), unit-test fixtures, decorative art or historical release cards (`src/components/fanout/map.ts:49`, `src/pages/og/[kind]/[slug].png.ts:17`, `public/demo/bunny.svg`), or upstream/downstream repos (`moq-dev/demos` and `moq-dev/moq`, tracked in their own issues).

## Plan

Copy and icon choices (settled):
- Use plain `"Tears of Steel"` headings on the homepage card (`src/pages/index.astro`) and `/demo` card (`src/pages/demo.mdx`) with no invented marketing taglines.
- Keep `src/pages/index.astro`'s body copy (`"Watch a live broadcast via the <moq-watch> web component or tree-shakable JS library."`) and update `src/pages/demo.mdx`'s description to `"Watch a live broadcast of Tears of Steel. The video player is available as a (tree-shakable) Javascript library or <moq-watch> web component."` (with `alt="Tears of Steel"`).
- Use the existing hand-drawn SVG icon `/icons/use-case/distribution.svg` on both cards (matching the adjacent Publish card's `/icons/use-case/contribution.svg`), keeping `public/demo/bunny.svg` intact for decorative `src/components/fanout/map.ts` (`bunny-live`) and `src/pages/og/[kind]/[slug].png.ts` (`watch` page OG card).

Steps:

- Update live `moq.dev` references from `bbb.hang` / Big Buck Bunny to `tos.hang` / Tears of Steel:
  - `src/pages/index.astro` — homepage demo card (`title: "Tears of Steel"`, `icon: "/icons/use-case/distribution.svg"`, `href: "/watch?project=demo&name=tos.hang"`) and hero `<moq-watch>` snippet (`href="/watch?project=demo&name=tos.hang"`, `name="tos.hang"`).
  - `src/pages/demo.mdx` — `/demo` card (`href="/watch?project=demo&name=tos.hang"`, `src="/icons/use-case/distribution.svg"`, `alt="Tears of Steel"`, heading `"Tears of Steel"`, description `"Watch a live broadcast of Tears of Steel. The video player is available as a (tree-shakable) Javascript library or <moq-watch> web component."`), CLI + `ffplay` recipe, native `moq play` recipe, GStreamer `moqsrc` recipe (`broadcast=tos.hang`), and Next Steps embed link (`/watch?project=demo&name=tos.hang#embed-it`).
  - `src/pages/watch.mdx` — hosted player example (`[Tears of Steel](https://moq.watch/demo/tos.hang)`), embed link (`/watch?project=demo&name=tos.hang#embed-it`), and `<moq-watch>` snippet (`name="tos.hang"`).
  - `src/components/watch.astro` — missing-parameter fallback link (`/watch?project=demo&name=tos.hang`, "Watch Tears of Steel").
  - `scripts/smoke.ts` — update the `/watch?project=demo&name=bbb.hang` smoke route to `tos.hang`.
  - `README.md` — `/watch` URL example (`/watch?project=demo&name=tos.hang`).
- Verify:
  - `curl -fsS https://cdn.kixel.ai/fetch/demo/tos.hang/catalog.json` returns HTTP 200 with video and audio tracks.
  - `just ci` passes (`just check`, `just test`, live `just build`, `scripts/check-pages.ts`, Nix Bun-version check).
  - In `just dev`, confirm `/`, `/demo`, `/watch` (missing params fallback), and `/watch?project=demo&name=tos.hang` render cleanly and play live video + audio.

## Waiting

- kixel.ai: `demo/tos.hang` must be live on `cdn.kixel.ai` and listed in `https://demo.moq.dev/demos.json` (via `moq-dev/demos/quest/m2/demo-tos-stream.md`) before cutting over `moq.dev`, so the post-deploy `demos.json` parity check stays green. Verify with `curl -fsS https://cdn.kixel.ai/fetch/demo/tos.hang/catalog.json` returning HTTP 200 with video and audio tracks and `curl -fsS https://demo.moq.dev/demos.json | grep -q 'moq.watch/demo/tos.hang'`.

## Closes

- [#428](https://github.com/moq-dev/moq.dev/issues/428)
