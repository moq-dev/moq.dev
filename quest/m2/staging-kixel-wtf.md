# [S] Point staging links and endpoints from moq.wtf to kixel.wtf

## Goal

Staging builds of `moq.dev`, `moq.pub`, and `moq.watch` point at `kixel.wtf`
instead of the retiring `moq.wtf` domain, with zero remaining `moq.wtf`
references in the repository and without breaking live (`api.moq.pro`) across
intermediate `release` merges.

Non-goals: changing live (`moq.pro`, the live relay `cdn.moq.dev`, and
`api.moq.pro`) or local development endpoints.

## Plan

Staging is moving from `moq.wtf` to `kixel.wtf`, after which `moq.wtf` will be
retired.

Decided (maintainer): select the v1 vs legacy try API wire shape per
environment at build/setup time until live flips to `api.kixel.ai` (no runtime
fallback). `api.kixel.wtf` (and `api.kixel.ai`) serve `POST /v1/try/token` and
`POST /v1/try/watch` with `expiresAt` as an ISO date string, whereas
`api.moq.pro` serves `POST /try/token` and `POST /try/watch` with a numeric
Unix timestamp. Selecting the wire shape per environment lets staging move to
`api.kixel.wtf` on `main` without breaking intermediate merges from `main` into
`release` before live flips.

Steps:

- Update `sites/lib/try.ts` (and its callers in `src/lib/try.ts`,
  `sites/pub/src/main.ts`, `sites/watch/src/main.ts`, plus `env.d.ts` and
  `sites/lib/try.test.ts`) to choose the v1 (`/v1/try/*` + ISO date string
  `expiresAt`) vs legacy (`/try/*` + numeric `expiresAt`) wire shape at
  build/setup time per environment—never by falling back at runtime. Cover both
  shapes in `sites/lib/try.test.ts`.
- Update `proUrl` in `src/pages/index.astro` and `src/layouts/global.astro`
  (including the comment in `global.astro`) from `https://moq.wtf` to
  `https://kixel.wtf` (optionally deduplicating `proUrl` into `src/lib/site.ts`),
  and check any staging-facing links (such as `src/pages/demo.mdx`) while
  leaving live `moq.pro` links to `/quest/m2/live-kixel-ai.md`.
- Update `.env.staging` from `https://cdn.moq.wtf` and `https://api.moq.wtf` to
  `https://cdn.kixel.wtf` and `https://api.kixel.wtf`.
- After deleting this quest, verify `rg --hidden --glob '!.git/**' "moq\.wtf"`
  returns no hits. Run `just build staging` and check that the built staging
  output links to `https://kixel.wtf` and configures `cdn.kixel.wtf`,
  `api.kixel.wtf`, and the `/v1/try/*` wire shape, then run `just ci` (which
  overwrites `dist/` with a live build and verifies the legacy `api.moq.pro`
  path still passes). After staging deploys, verify anonymous publishing
  (`POST /v1/try/token`) and opening the tokenless share link in a separate
  browser session (`POST /v1/try/watch`) both succeed against `api.kixel.wtf`
  and `cdn.kixel.wtf`.

## Waiting

- kixel.wtf: `https://kixel.wtf`, `https://cdn.kixel.wtf`, and
  `https://api.kixel.wtf` (both `POST /v1/try/token` and `POST /v1/try/watch`;
  `/try/*` returns 404 there) are live and serving staging traffic; check with
  `curl -fsSI https://kixel.wtf` and confirming both `/v1/try/*` routes and the
  relay respond on `kixel.wtf` before switching.

## Closes

- [#349](https://github.com/moq-dev/moq.dev/issues/349)

## Related

- [Point live links and API from moq.pro to kixel.ai](/quest/m2/live-kixel-ai.md) - moves live to `api.kixel.ai` and drops the legacy `/try/*` wire shape once live flips
