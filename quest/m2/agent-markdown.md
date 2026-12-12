# [M] moq.dev answers agents in Markdown

## Goal

Every moq.dev page has a Markdown version. A request for a page with
`Accept: text/markdown` gets it with `Content-Type: text/markdown` and
`Vary: Accept`, while browsers still get HTML. The same Markdown is also a
static file at the page's `.md` URL, linked from `/llms.txt` and from a
`<link rel="alternate" type="text/markdown">` in the page head.
isitagentready.com's Markdown check passes on staging.

moq.pub and moq.watch are apps, not documents, so they're out of scope.

## Plan

Decided 2026-11-28 (maintainer, `/quest-plan`):

- ✅ Build it ourselves (rejected: keeping the 2026-11-21 rejection; upgrading
  the zone to Pro for Cloudflare's Markdown for Agents toggle, which the Free
  plan lacks). This supersedes the 2026-11-21 decision against Markdown copies.
- ✅ Accept negotiation plus static `.md` URLs, staying on Workers Free
  (rejected: the same on Workers Paid; `.md` URLs only). The Worker must run
  first for page paths, and the Free plan caps it at 100k requests a day.
  moq.dev served 4,000 to 9,000 HTML requests a day in late November 2026, so
  a traffic spike above the cap fails page loads until the daily reset. The
  maintainer accepted that risk.

Correction 2026-12-03 ([agent traffic](/quest/m2/agent-traffic.md)): the
account is already on Workers Paid. Its Workers served 1.2 to 1.5 million
requests a day in late November 2026, far above Free's 100k account-wide cap,
so the cap and its risk don't apply.

Recommendations:

- Convert the built HTML in `dist/` to Markdown after `astro build`, rather
  than the MDX sources, so the `.astro` pages are covered and the output
  matches what readers see. Use a maintained HTML-to-Markdown library, and
  convert only the page's main content, not the navigation or footer.
- Interactive components (the relay mesh, charts, demos) render as nothing
  useful. Give each a short text fallback in its HTML, which then serves
  screen readers too, rather than special-casing them in the converter.
- Scope `run_worker_first` to page paths only, never `/_astro/` or other
  assets, and keep the Worker's HTML path a plain `ASSETS.fetch` passthrough,
  so a Worker bug can't take down static assets.
- Point `/llms.txt` entries at the `.md` URLs, as llmstxt.org suggests.
- Reuse what doc.moq.dev's worker in moq-dev/moq (`doc/worker.ts`, from
  [moq-dev/moq#9375](https://github.com/moq-dev/moq/pull/9375)) does for
  negotiation and headers, so the two sites answer agents the same way.
- Breakage signal: a Worker unit test for negotiation (HTML by default,
  Markdown on `Accept: text/markdown`, `Vary: Accept` on both), plus a
  build check that every page in `pages()` has a non-empty `.md` file.

## Related

- [Agent traffic](/quest/m2/agent-traffic.md) - counts Markdown responses once this ships
- [moq-dev/moq: doc.moq.dev answers agents in Markdown](https://github.com/moq-dev/moq/blob/main/quest/m3/release/doc-markdown.md) - the docs half
