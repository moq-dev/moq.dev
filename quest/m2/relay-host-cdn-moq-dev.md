# [XS] Switch site relay host from cdn.moq.pro to cdn.moq.dev

## Goal

Every live site example, demo page, and default relay configuration in `moq.dev`
uses `cdn.moq.dev` instead of `cdn.moq.pro`, matching `doc.moq.dev` and
`moq-dev/moq` so users and AI agents see one canonical relay hostname.

Non-goals: rewriting historical blog posts under `src/pages/blog/` or changing
`api.moq.pro` / `moq.pro` product links.

## Plan

Decided 2026-12-04 ([#330](https://github.com/moq-dev/moq.dev/issues/330)):
`cdn.moq.dev` is the canonical public relay hostname (`cdn.moq.dev` and
`cdn.moq.pro` resolve to the same CDN endpoints).

Decided 2026-12-11 (maintainer, `/quest-import` of #330): ✅ split the relay host
switch into its own ready `[XS]` quest ahead of the AI-agent evaluation links
(rejected: blocking the host switch on the `doc.moq.dev` comparison page or
committing marketing stubs).

Files to update:

- `src/pages/index.astro`: hero `<moq-watch>` snippet (`https://cdn.moq.dev/demo/bbb.hang`)
- `src/pages/demo.mdx`: CLI, FFmpeg, and GStreamer examples (`/demo` and `/anon`)
- `src/pages/boy.mdx`: relay hostname reference
- `.env.live`: `PUBLIC_RELAY_URL="https://cdn.moq.dev"` (keep `PUBLIC_API_URL="https://api.moq.pro"` and confirm `/try` token/watch flows and `bbb.hang` playback work against `cdn.moq.dev` before landing)
- `sites/pub/src/main.ts`, `sites/watch/src/main.ts`, `sites/env.d.ts`, `sites/lib/broadcast.test.ts`: default fallback and help text
- `README.md` and `tools/cards/cards.ts`: public relay examples

Leave `src/pages/blog/*.mdx` untouched as historical posts.

Verify with `just ci`, check
`rg --hidden --glob '!.git/**' --glob '!quest/**' "cdn\.moq\.pro"` confirms only
historical blog posts remain, and verify live `/watch?project=demo&name=bbb.hang`
connects to `cdn.moq.dev` with `bun astro dev --mode live` (or `just prod`,
since plain `just dev` loads `.env.development` and points at
`http://localhost:4443`).

## Related

- [#330](https://github.com/moq-dev/moq.dev/issues/330) - split across this quest and the evaluation-links quest that closes it
- [AI-agent evaluation links](/quest/m2/agent-eval-links.md) - second half of #330
