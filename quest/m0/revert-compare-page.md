# [XS] Revert /compare protocol matrix from moq.dev

## Goal

Revert [PR #458](https://github.com/moq-dev/moq.dev/pull/458) (`aaaae38`) so
`moq.dev` stays a thin shell with no hand-maintained wire-spec matrix, no 404
link to `https://doc.moq.dev/draft/kixel`, and no unintended `/compare` entries
in `sitemap.xml`, `llms.txt`, or `llms-full.txt` before the next `main` →
`release` cut.

Non-goals: building an unlisted/`noindex` page mechanism in `moq.dev`, editing
protocol docs (tracked upstream in
[moq-dev/moq#15022](https://github.com/moq-dev/moq/issues/15022)), or touching
existing `https://doc.moq.dev/concept/use-case/compare` links.

## Plan

Decided 2026-12-30 (maintainer): ✅ revert `/compare` (`#458`) from `moq.dev`
and track hosting the `moq-lite` vs `kixel-net` vs `moq-transport` comparison
on `doc.moq.dev` in
[moq-dev/moq#15022](https://github.com/moq-dev/moq/issues/15022) (rejected:
keeping `/compare` in `moq.dev` with new unlisted/`noindex` plumbing; keeping
it public and adding it to nav; leaving it as-is).

Context: PR `#458` landed unreviewed (`+1,356 LOC`) 6 hours after `#453`
codified "never mirror docs" in `VISION.md` and `AGENTS.md`. Its 749-line wire
spec table will rot as drafts move, links twice to a 404
(`https://doc.moq.dev/draft/kixel`), and is automatically indexed in
`sitemap.xml`, `llms.txt`, and `llms-full.txt` despite being titled
"unlisted".

Steps:

- Delete `src/lib/compare.ts`, `src/lib/compare.test.ts`, and
  `src/pages/compare.astro`.
- Remove the `compare` entry from `PAGES` in
  `src/pages/og/[kind]/[slug].png.ts`.
- Confirm no remaining references to `/compare` or `@/lib/compare` exist
  outside external `doc.moq.dev/concept/use-case/compare` links.
- Verify:
  - Run `just ci` cleanly.
  - Confirm `dist/compare/`, `dist/compare.md`, and `dist/og/page/compare.png`
    are absent and `/compare` no longer appears in `dist/sitemap.xml`,
    `dist/llms.txt`, or `dist/llms-full.txt`.

## Related

- [moq-dev/moq#15022](https://github.com/moq-dev/moq/issues/15022) - upstream issue to host the protocol comparison matrix on `doc.moq.dev`
