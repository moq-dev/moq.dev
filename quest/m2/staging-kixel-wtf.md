# [XS] Point staging links and endpoints from moq.wtf to kixel.wtf

## Goal

Staging builds of `moq.dev`, `moq.pub`, and `moq.watch` point at `kixel.wtf`
instead of the retiring `moq.wtf` domain, with zero remaining `moq.wtf`
references in the repository.

Non-goals: changing live (`moq.pro` / `cdn.moq.dev` / `api.moq.pro`) or local
development endpoints.

## Plan

Staging is moving from `moq.wtf` to `kixel.wtf`, after which `moq.wtf` will be
retired.

Steps:

- Update `proUrl` in `src/pages/index.astro` and `src/layouts/global.astro`
  (including the comment in `global.astro`) from `https://moq.wtf` to
  `https://kixel.wtf` (optionally deduplicating `proUrl` into `src/lib/site.ts`).
- Update `.env.staging` from `https://cdn.moq.wtf` and `https://api.moq.wtf` to
  `https://cdn.kixel.wtf` and `https://api.kixel.wtf`.
- Verify `rg --hidden "moq\.wtf"` returns no hits outside git history, run
  `just build staging` and `just ci`, and check that the built staging site
  links to `https://kixel.wtf` and configures the `kixel.wtf` relay/API URLs.

## Waiting

- kixel.wtf: `https://kixel.wtf`, `https://cdn.kixel.wtf`, and
  `https://api.kixel.wtf` are live and serving staging traffic; check with
  `curl -fsSI https://kixel.wtf` and confirming staging `/try` and relay
  endpoints answer on `kixel.wtf` before switching.

## Closes

- [#349](https://github.com/moq-dev/moq.dev/issues/349)
