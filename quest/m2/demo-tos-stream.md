# [XS] Switch live demo stream from bbb.hang to tos.hang

## Goal

Switch every live demo link, fallback link, `<moq-watch>` snippet, and CLI/GStreamer/README recipe on `moq.dev` from `demo/bbb.hang` to `demo/tos.hang` once `demo/tos.hang` is live on `cdn.moq.dev`, leaving frozen blog posts, test fixtures, decorative fanout/OG art, and historical social cards untouched.

Non-goals: editing published blog posts (`src/pages/blog/update-00.mdx`, `open-for-business.mdx`, `moqbs.mdx`, `first-cdn.mdx` — frozen snapshots per `VISION.md`), unit-test fixtures (`src/lib/try-api.test.ts:88,94`), decorative art or historical release cards (`src/components/fanout/map.ts:49`, `tools/cards/cards.ts:129-133,240,252-254`, `public/demo/bunny.svg`), or upstream/downstream repos (`moq-dev/demos` and `moq-dev/moq`, tracked in their own issues).

## Plan

Copy and icon choices (settled):
- Use plain `"Tears of Steel"` headings on the homepage card (`src/pages/index.astro:43-48`) and `/demo` card (`src/pages/demo.mdx:33-40`) with no invented marketing taglines.
- Keep `src/pages/index.astro`'s body copy (`"Watch a live broadcast via the <moq-watch> web component or tree-shakable JS library."`) and update `src/pages/demo.mdx`'s description to `"Watch a live broadcast of Tears of Steel. The video player is available as a (tree-shakable) Javascript library or <moq-watch> web component."` (with `alt="Tears of Steel"`).
- Use the existing hand-drawn SVG icon `/icons/use-case/distribution.svg` on both cards (matching the adjacent Publish card's `/icons/use-case/contribution.svg`), keeping `public/demo/bunny.svg` intact for decorative `src/components/fanout/map.ts:49` (`bunny-live`) and `tools/cards/cards.ts:129-133` (`og-watch`).

Steps:

- Update live `moq.dev` references from `bbb.hang` / Big Buck Bunny to `tos.hang` / Tears of Steel:
  - `src/pages/index.astro:43-48` — homepage demo card (`title: "Tears of Steel"`, `icon: "/icons/use-case/distribution.svg"`, `href: "/watch?project=demo&name=tos.hang"`).
  - `src/pages/index.astro:182-193` — hero `<moq-watch>` snippet (`href="/watch?project=demo&name=tos.hang"`, `name="tos.hang"`).
  - `src/pages/demo.mdx:33-40` — `/demo` card (`href="/watch?project=demo&name=tos.hang"`, `src="/icons/use-case/distribution.svg"`, `alt="Tears of Steel"`, heading `"Tears of Steel"`, description `"Watch a live broadcast of Tears of Steel. The video player is available as a (tree-shakable) Javascript library or <moq-watch> web component."`).
  - `src/pages/demo.mdx:117-123` — CLI + `ffplay` recipe (`Tears of Steel`, `--broadcast tos.hang`).
  - `src/pages/demo.mdx:136-141` — native `moq play` recipe (`Tears of Steel`, `--broadcast tos.hang`).
  - `src/pages/demo.mdx:213-216` — GStreamer `moqsrc` recipe (`broadcast=tos.hang`).
  - `src/pages/demo.mdx:235` — Next Steps embed link (`/watch?project=demo&name=tos.hang#embed-it`).
  - `src/pages/watch.mdx:29`, `:33`, `:47` — hosted player example (`[Tears of Steel](https://moq.watch/demo/tos.hang)`), embed link (`/watch?project=demo&name=tos.hang#embed-it`), and `<moq-watch>` snippet (`name="tos.hang"`).
  - `src/components/watch.tsx:18` — `ErrorBoundary` fallback link (`/watch?project=demo&name=tos.hang`, `"Watch Tears of Steel"`), or whatever fallback `/quest/m2/embed-watch-and-publish.md` leaves if it lands first.
  - `README.md:28-29` — `/watch` URL example (`/watch?project=demo&name=tos.hang`).
  - `quest/m2/embed-watch-and-publish.md:29` — verification checklist URL (`/watch?project=demo&name=tos.hang`), if still open when this lands.
- Verify:
  - `curl -fsS https://cdn.moq.dev/fetch/demo/tos.hang/catalog.json` returns HTTP 200 with video and audio tracks.
  - `just ci` passes (`just check`, `just test`, live `just build`, `scripts/check-pages.ts`, Nix Bun-version check).
  - In `just dev`, confirm `/`, `/demo`, `/watch` (missing params fallback), and `/watch?project=demo&name=tos.hang` render cleanly and play live video + audio.

## Waiting

- moq-dev/moq.pro: `demo/tos.hang` must be live on `cdn.moq.dev` (from `moq-dev/moq.pro`'s `quest/m2/yc-launch-wedges/demo-tos-stream.md`) before cutting over `moq.dev`; verify with `curl -fsS https://cdn.moq.dev/fetch/demo/tos.hang/catalog.json` returning HTTP 200 with video and audio tracks.

## Related

- `/quest/m2/embed-watch-and-publish.md` - rewrites `src/components/watch.tsx` and names `/watch?project=demo&name=bbb.hang` in its verification checklist; whichever lands second updates cleanly

## Closes

- [#428](https://github.com/moq-dev/moq.dev/issues/428)
