# [XS] Restore live kixel.ai links and logo after launch

## Goal

Reverse the temporary `moq.pro` fallback from `#478` once `kixel.ai` launches with [PR #457](https://github.com/moq-dev/moq.dev/pull/457) (`blog: moq.pro is now kixel.ai`), so live `moq.dev` links, logo, copy, and `scripts/check-pages.ts` consistently point to `https://kixel.ai` (matching staging's `https://kixel.wtf` and live `cdn.kixel.ai`/`api.kixel.ai` endpoints).

Non-goals: editing frozen blog posts, altering `cdn.kixel.ai` / `api.kixel.ai` / `hello@kixel.us`, or editing/merging PR #457 itself.

## Plan

Decided 2026-12-30 (maintainer): ✅ track reversing `#478` as a gated `m2` quest waiting on `kixel.ai` launch and `#457`, keeping `#457` focused solely on the launch blog post (rejected: folding the site-wide link flip into `#457`; dropping and doing it manually).

Decided 2026-12-31 (maintainer, /quest-run): ✅ `kixel.ai` is launched, so build and review the PR now but do not merge it until [PR #457](https://github.com/moq-dev/moq.dev/pull/457) merges, so the two ship together. The PR keeps a `## Waiting` item on `#457` until then (rejected: merging regardless of `#457`; not starting yet).

Steps:

1. Restore `public/layout/kixel-icon.svg` (from `git show ca1209cb^:public/layout/kixel-icon.svg`) and delete `public/layout/pro-icon.svg`.
2. Switch live `proUrl`, nav/footer/Managed CDN card heading & icon, and use-case copy back from `moq.pro` to `kixel.ai` in `src/layouts/global.astro`, `src/pages/index.astro`, `src/pages/distribution.astro`, and `src/pages/robotics.astro`.
3. Update `scripts/check-pages.ts` so `live` mode expects `https://kixel.ai` instead of `https://moq.pro`.
4. Verify with `just ci` (including live + staging `check-pages.ts` and Chromium smoke) and check `/` visually in `NO_OPEN=1 just dev --port 0`.
