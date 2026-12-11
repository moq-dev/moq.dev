# [XS] Point staging links and endpoints from moq.wtf to kixel.wtf

## Goal

Staging builds of `moq.dev`, `moq.pub`, and `moq.watch` point at `kixel.wtf`
instead of the retiring `moq.wtf` domain, with zero remaining `moq.wtf`
references in the repository.

Non-goals: changing live (`moq.pro`, the live relay, and `api.moq.pro`) or
local development endpoints.

## Plan

Staging is moving from `moq.wtf` to `kixel.wtf`, after which `moq.wtf` will be
retired.

Steps:

- Update `proUrl` in `src/pages/index.astro` and `src/layouts/global.astro`
  (including the comment in `global.astro`) from `https://moq.wtf` to
  `https://kixel.wtf` (optionally deduplicating `proUrl` into `src/lib/site.ts`).
- Update `.env.staging` from `https://cdn.moq.wtf` and `https://api.moq.wtf` to
  `https://cdn.kixel.wtf` and `https://api.kixel.wtf`.
- After deleting this quest, verify `rg --hidden --glob '!.git/**' "moq\.wtf"`
  returns no hits. Run `just build staging` and check that the built staging
  output links to `https://kixel.wtf` and configures the `kixel.wtf` relay/API
  URLs, then run `just ci` (which overwrites `dist/` with a live build). After
  staging deploys, verify anonymous publishing (`POST /try/token`) and opening
  the tokenless share link in a separate browser session (`POST /try/watch`)
  both succeed against `api.kixel.wtf` and `cdn.kixel.wtf`.

## Waiting

- kixel.wtf: `https://kixel.wtf`, `https://cdn.kixel.wtf`, and
  `https://api.kixel.wtf` (both `POST /try/token` and `POST /try/watch`) are
  live and serving staging traffic; check with `curl -fsSI https://kixel.wtf`
  and confirming both `/try` routes and the relay respond on `kixel.wtf` before
  switching.

## Closes

- [#349](https://github.com/moq-dev/moq.dev/issues/349)
