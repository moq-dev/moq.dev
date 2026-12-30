# [M] Verify built dist, staging parity, and Worker runtime in just ci

## Goal

`just ci` mechanically proves built site and Worker invariants across both
`live` and `staging` outputs:

- Every internal `<a href>`, `<img src>`, `<video src>`, `<source src>`, and
  hash anchor across built `dist/` HTML resolves cleanly, with no broken local
  assets or dead internal paths.
- `public/_redirects` has valid syntax, no redirect loops, and no collisions
  with built pages; every internal redirect target exists in `dist/`.
- Every built `.md` page and `/llms-full.txt` has a top-level heading, preserves
  fenced code blocks and GFM tables, and contains no empty links or leaked
  interactive UI controls.
- `staging` builds pass `just build staging` (into an isolated output dir or
  sequentially after `live` checks) and emit `X-Robots-Tag: noindex` in
  `dist/_headers`, omit `<link rel="canonical">` on every page, and point links
  at `kixel.wtf` / `new.moq.pub` / `new.moq.watch`.
- A real Worker integration test runs `worker/index.ts` against built `dist/`
  files and `wrangler.jsonc`'s `run_worker_first` rules, covering `Accept:
  text/markdown`, `Vary: Accept`, `Link` headers, staging `X-Robots-Tag`, Go
  vanity (`/moq`, `/moq-ffi`), custom `/404` without `immutable` caching, and
  `POST /voice/token` (`405` non-POST, `503` unconfigured, and `403`
  missing/invalid challenge body matching the pinned `@moq/demo-voice/worker`;
  non-JSON `415` is added later in
  [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md)).

Non-goals: headless Chromium rendering or live network checks (covered in
[/quest/m0/browser-smoke-ci.md](/quest/m0/browser-smoke-ci.md) and
[/quest/m0/smoke-checked-versioned-deploys.md](/quest/m0/smoke-checked-versioned-deploys.md)),
external `doc.moq.dev` HTTP fetches during local `just ci`, or changing the
Worker's public routes.

## Plan

Decided 2026-12-29 (maintainer): ✅ expand `just ci` with full-site `dist/`
link/asset/redirect/Markdown checks, `staging` build parity, and real Worker
runtime integration tests against built `dist/` alongside headless Playwright
browser smoke in [/quest/m0/browser-smoke-ci.md](/quest/m0/browser-smoke-ci.md)
(rejected: keeping `scripts/check-pages.ts` minimal; skipping Playwright).

Steps:

- **Expand `scripts/check-pages.ts` (static `dist/` verifier)**:
  - Keep existing landing-page, `/huh` section/diagram text, and canonical checks.
  - Crawl every `dist/**/*.html` file with `HTMLRewriter` to collect:
    - All element `id`s per route, verifying every internal `<a href="/...">`
      and `#fragment` resolves to a built route (or valid `public/_redirects`
      source) and existing anchor ID.
    - All internal `<img src>`, `<video src>`, `<source src>`, `<link href>`,
      and `<script src>` paths, verifying each file exists in `dist/` (and
      `/assets/*.js` / `/assets/*.wasm` are present for media worklets/libav).
  - Validate `public/_redirects` (parse source/target/status, reject cycles,
    reject collisions with built pages unless intentionally routed, and verify
    every root-relative target exists in `dist/`).
  - Validate every built `dist/**/*.md` and `dist/llms-full.txt`: non-empty
    `# ` heading, no `](` empty targets, no broken internal `https://moq.dev/...`
    links, and every page in `dist/` (except `/404/`) has a matching `.md` file.
- **Add `staging` build parity check in `justfile`**:
  - Build `staging` (for example with `astro build --mode staging --outDir .tmp/dist-staging`
    plus `scripts/headers.ts staging .tmp/dist-staging` so `dist/` stays live
    for parallel checks or clean inspection) and assert:
    - `.tmp/dist-staging/_headers` appends `X-Robots-Tag: noindex` for `/*`.
    - No page in `.tmp/dist-staging/**/*.html` emits `<link rel="canonical">`.
    - `.tmp/dist-staging/index.html` links `https://kixel.wtf`, and `/watch` /
      `/publish` point at `https://new.moq.watch` / `https://new.moq.pub`.
- **Add Worker integration test against built `dist/`**:
  - Add a test script or `bun test` integration step run after `just build live`
    that serves actual `dist/` assets through `worker/index.ts` honoring
    `wrangler.jsonc`'s `run_worker_first` and `dist/_headers` rules (or boots
    Miniflare/Wrangler locally without network):
    - Exercise every built route with `Accept: text/html` and `Accept: text/markdown`
      (`Vary: Accept`, `Link` headers on HTML only, 200 Markdown matching
      `dist/*.md`).
    - Exercise `NOINDEX: true` staging responses, `/moq?go-get=1` + `/moq-ffi?go-get=1`,
      missing `/_astro/missing.js` (404 HTML without `immutable` cache headers),
      and `POST /voice/token` (`405` on `GET`, `503` unconfigured, and `403`
      `{ error: "challenge" }` on malformed/non-JSON/missing-challenge body
      against the current `demos` pin; leave the `415` non-JSON assertion for
      [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md)).
- Verify:
  - Inject a broken internal link, broken anchor, broken `_redirects` target,
    and missing staging `noindex` one by one and confirm `just ci` fails loudly
    on each, then revert.
  - Run `just ci` cleanly before pushing.

## Related

- [/quest/m0/browser-smoke-ci.md](/quest/m0/browser-smoke-ci.md) - headless Chromium verification of runtime/browser invariants
- [/quest/m0/ci-worker-and-process-hygiene.md](/quest/m0/ci-worker-and-process-hygiene.md) - widens Wrangler dry-run triggers and `just ci` process cleanup
- [/quest/m0/smoke-checked-versioned-deploys.md](/quest/m0/smoke-checked-versioned-deploys.md) - extends these checks to post-upload Cloudflare preview URLs
- [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md) - updates `@moq/demo-voice/worker` contract (`415` non-JSON, Turnstile hostnames)
