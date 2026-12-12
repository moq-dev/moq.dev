# [S] Delete public assets nothing references

## Goal

Every file under `public/` is referenced by a page, a stylesheet, a tool, `_redirects`, or a named outside consumer.
The orphans are deleted, so the deploy stops shipping about 1 MB of art no page shows.

## Plan

Found by the code audit in [#360](https://github.com/moq-dev/moq.dev/pull/360), which left them alone because each
file is a public URL. No built page, stylesheet, script, or Markdown version in `dist/` (a live build), and no
tool under `tools/`, names:

- `public/layout/`: `blog-icon.svg`, `blog-word.svg`, `demo-icon.svg`, `demo-word.svg`, `docs-icon.svg`,
  `docs-word.svg`, `discord-word.svg`, `github-word.svg`, `pro-word.svg` (the sidebar entries of the deleted
  `nav-link.astro`), and `explain.svg`, `publish.svg`, `rocket.svg`, `rss.svg`, `source.svg`, `watch.svg`,
  `underline.svg`, `logo.svg` (the header uses `/home/logo.svg`).
- `public/watch/bunny.png` (384 KB), `public/demo/publish.svg`.
- `public/blog/forward-error-correction/tubes.png` (386 KB), `public/blog/you-dont-need-it/guest3.png`,
  `public/blog/open-for-business/favicon.svg`.
- `public/drawn/`: `arrow-2.svg`, `arrow-4.svg`, `arrow-5.svg`, `arrow-6.svg`, `stroke-3.svg`, `stroke-5.svg`,
  `underline-2.svg` (`public/icons/README.md` describes the arrows; update it with them).

Steps:

- Recheck each against a fresh build of `main`, since pages change. Search the built output rather than the
  sources: half the icon paths are built from an `icon:` value at render time. `public/icons/cards/` is only read
  by `tools/cards/render.ts`, which is a reference.
- `public/icons/README.md` ships as `https://moq.dev/icons/README.md`; move it out of `public/`.
- Search `moq-dev/moq` (its docs and READMEs) for `moq.dev/<path>` before deleting a file, and keep any it embeds.
- Delete the rest. A blog image an old post no longer shows needs no redirect.
- Verify with `just ci`, then compare the built pages' `<img>`, `url()`, and `og:image` targets against `dist/`:
  none may 404.
