# [S] Point live links and API from moq.pro to kixel.ai

## Goal

When `kixel.ai` opens, the live sites (`moq.dev`, `moq.pub`, `moq.watch`) use
`https://api.kixel.ai` for anonymous try credentials and link to
`https://kixel.ai` for the managed CDN dashboard, while keeping
`https://cdn.moq.dev` as the live relay and keeping anonymous publish and share
links working.

Non-goals: switching the live relay away from `cdn.moq.dev` (already migrated
from `cdn.moq.pro` in [#356](https://github.com/moq-dev/moq.dev/pull/356)),
changing staging or local development endpoints, or rewriting historical blog
posts under `src/pages/blog/`.

## Plan

Decided (maintainer): keep `cdn.moq.dev` as the live relay, use `api.kixel.ai`
with the v1 try API (`/v1/try/token`, `/v1/try/watch`, ISO date string
`expiresAt`), and coordinate with
[Point staging links and endpoints from moq.wtf to kixel.wtf](/quest/m2/staging-kixel-wtf.md)
so staging can move early without breaking intermediate `release` merges.

Steps:

- Update `.env.live` to set `PUBLIC_API_URL="https://api.kixel.ai"` while
  keeping `PUBLIC_RELAY_URL="https://cdn.moq.dev"`.
- Update live dashboard links, labels, and asset references from `moq.pro` to
  `kixel.ai`:
  - `src/pages/index.astro`: `proUrl` live fallback and the Managed CDN card
    heading.
  - `src/layouts/global.astro`: `proUrl` live fallback, its comment, header
    button label, and footer link label.
  - `src/pages/demo.mdx`: `https://moq.pro/icons/box.svg`, `rocket.svg`, and
    `puzzle.svg`—verify they are served on `https://kixel.ai/icons/` or copy
    them into `public/` before switching.
  - Prose mentions in `src/pages/distribution.astro`, `src/pages/robotics.astro`,
    and operational docs in `README.md` (including updating `/try/*` references
    once both environments use `/v1/try/*`). Leave blog posts under
    `src/pages/blog/` unchanged as historical record. (`sites/env.d.ts` named
    in the issue no longer exists on `main`; `ImportMetaEnv` lives in root
    `env.d.ts`.)
- Update `sites/lib/try.ts` and `sites/lib/try.test.ts` (and callers in
  `src/lib/try.ts`, `sites/pub/src/main.ts`, `sites/watch/src/main.ts` if
  affected) for `api.kixel.ai`'s `/v1/try/*` routes and ISO date string
  `expiresAt`:
  - If `/quest/m2/staging-kixel-wtf.md` has already landed, delete the legacy
    `/try/*` + numeric `expiresAt` branch and any per-environment wire-shape
    selector so all deployed environments use v1 directly.
  - If `/quest/m2/staging-kixel-wtf.md` has not landed yet, keep per-environment
    build/setup-time selection (no runtime fallback) until staging moves off
    `api.moq.wtf`.
- Run `just ci` and `just build live`, confirm the built live output points at
  `https://kixel.ai`, `https://api.kixel.ai`, and `https://cdn.moq.dev`, and
  verify after the `release` deploy that anonymous publishing
  (`POST /v1/try/token`) and opening the tokenless share link in a separate
  browser session (`POST /v1/try/watch`) both succeed.

## Waiting

- kixel.ai: `https://kixel.ai` and `https://api.kixel.ai` (`POST /v1/try/token`
  and `POST /v1/try/watch`) are live and serving production traffic; check with
  `curl -fsSI https://kixel.ai` and verifying `/v1/try/*` on `api.kixel.ai`
  before switching.

## Closes

- [#362](https://github.com/moq-dev/moq.dev/issues/362)

## Related

- [Point staging links and endpoints from moq.wtf to kixel.wtf](/quest/m2/staging-kixel-wtf.md) - adds per-environment v1 vs legacy try API selection so staging can switch before live
