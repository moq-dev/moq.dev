# [S] Retire stale orphan /source and /issues pages

## Goal

The unlinked, outdated `/source` and `/issues` pages are removed from `moq.dev`,
`sitemap.xml`, and `llms.txt`, and their paths redirect permanently to the
authoritative upstream documentation (`https://doc.moq.dev/lib/`) and issue
tracker (`https://github.com/moq-dev/moq/issues`).

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ delete `source.mdx` and
`issues.mdx` and 301-redirect them in `public/_redirects` instead of
maintaining duplicate crate/package/limitation lists on `moq.dev` (rejected:
rewriting both pages locally, which drifts whenever `moq-dev/moq` ships new
crates or closes limitations; deleting without redirects, which breaks existing
bookmarks and external links; implementing redirects in `worker/index.ts`, which
dotted `.md` paths bypass due to `wrangler.jsonc`'s `!/s*.*` and `!/i*.*`
`run_worker_first` exclusions).

Neither page is linked anywhere on `moq.dev`, yet `src/lib/pages.ts` publishes
both into `sitemap.xml` and `llms.txt` where coding agents ingest obsolete
claims (`moq-lite`, `hang-cli`/`hang-gst`/`hang-obs`, "no Node/server runtime
support", "no P2P", "no logging/metrics/health checks", "fixed bitrate", "no
viewer feedback", "Reno/CUBIC default").

Steps:

- Delete `src/pages/source.mdx` and `src/pages/issues.mdx`.
- Remove the `og-source` and `og-issues` entries from `tools/cards/cards.ts`,
  delete `public/og/page/source.png` and `public/og/page/issues.png`, remove
  their lock entries in `tools/cards/og.lock.json`, and delete
  `public/issues/warning.svg` after confirming nothing else references it.
- In `public/_redirects` (matching the existing `/setup/upgrade` and
  `/bin/relay/auth` redirects), add 301 permanent redirects for both HTML and
  Markdown paths:
  - `/source https://doc.moq.dev/lib/ 301`
  - `/source/ https://doc.moq.dev/lib/ 301`
  - `/source.md https://doc.moq.dev/lib.md 301`
  - `/issues https://github.com/moq-dev/moq/issues 301`
  - `/issues/ https://github.com/moq-dev/moq/issues 301`
  - `/issues.md https://github.com/moq-dev/moq/issues 301`
  Cloudflare Static Assets evaluates `public/_redirects` both directly (for
  dotted `.md` paths that bypass `run_worker_first`) and when `worker/index.ts`
  calls `env.ASSETS.fetch` (for `/source`, `/source/`, `/issues`, `/issues/`,
  and `Accept: text/markdown` requests).
- Verify `just ci` passes, verify `dist/_redirects` contains all six rules, and
  confirm neither `/source` nor `/issues` appears in the built
  `dist/sitemap.xml` or `dist/llms.txt`.

## Related

- [Delete public assets nothing references](/quest/m2/orphan-public-assets.md) - removes other unreferenced files under `public/`
- [Add HTTP Link discovery, agent-skills index, /llms-full.txt, and clean .md output](/quest/m1/agent-markdown-and-llms-full.md) - restructures `llms.txt` and agent endpoints
