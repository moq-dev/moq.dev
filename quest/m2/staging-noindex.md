# [S] Keep staging (new.moq.dev) out of search indexes

## Goal

Every page on `moq.dev` declares `<link rel="canonical" href="https://moq.dev/...">`,
and staging builds (`new.moq.dev`, plus `new.moq.pub` and `new.moq.watch`) send
`X-Robots-Tag: noindex` on both static asset responses and Worker responses so
search engines stop indexing staging as a duplicate of production.

Non-goals: blocking crawlers in staging's `robots.txt` (which would prevent
search engines from fetching staging pages to see `noindex` and drop already
indexed URLs) or routing all static assets through the Worker.

## Plan

Found by the first monthly agent-traffic run (`/quest/m2/agent-traffic.md`):
Googlebot made 341 requests to `new.moq.dev` in one week (versus 1,456 to
`moq.dev`), plus bingbot and OAI-SearchBot.

Steps:

- In `src/layouts/global.astro`, add `<link rel="canonical" href={pageUrl} />`
  in `<head>` (uses `Astro.site`, so both staging and live point at
  `https://moq.dev/...`). Add a unit/build assertion confirming canonical tags
  appear on built pages.
- On `moq.dev` staging builds (`--mode staging`, used by `just build staging`
  and `.github/workflows/deploy.yml`), emit `X-Robots-Tag: noindex` for static
  assets by appending a `/*` rule to `dist/_headers` during staging builds only
  (preserving the `/_astro/*` immutable rule and leaving `--mode live` builds
  untouched).
- In `worker/index.ts`, because Cloudflare Worker responses skip `_headers`,
  attach `X-Robots-Tag: noindex` whenever the request hits staging (keyed on a
  `wrangler.jsonc` `env.staging` var or `url.hostname === "new.moq.dev"`). Note
  that `agent-markdown.md` (PR #322) adds `run_worker_first` for page paths, so
  handling both `_headers` and Worker responses guarantees HTML, `.md`,
  `sitemap.xml`, `llms.txt`, `rss.xml`, and 404s all carry `noindex` on staging
  without invoking the Worker on images or CSS.
- Apply the same staging `X-Robots-Tag: noindex` behavior to `new.moq.pub` and
  `new.moq.watch` (`sites/lib/worker.ts` and their staging Vite builds).
- Add unit tests in `worker/index.test.ts` (and `sites/` worker tests) verifying
  `X-Robots-Tag: noindex` is set on staging and absent on live, plus a build
  check verifying `dist/_headers` has `noindex` for `--mode staging` and does
  not for `--mode live`.
- Verify with `just ci`, and after staging deploys confirm with `curl -sI` on
  `https://new.moq.dev/`, `https://new.moq.dev/sitemap.xml`, and
  `https://moq.dev/`.

## Closes

- [#327](https://github.com/moq-dev/moq.dev/issues/327)

## Related

- [Agent traffic](/quest/m2/agent-traffic.md) - measures whether Googlebot's staging crawl drops after this ships
- [Agent Markdown](/quest/m2/agent-markdown.md) - touches `src/layouts/global.astro`, `worker/index.ts`, and `wrangler.jsonc`
