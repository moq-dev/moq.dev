# [M] Add HTTP Link discovery, agent-skills index, /llms-full.txt, and clean .md output

## Goal

Coding agents fetching `moq.dev` discover Markdown twins, `/llms.txt`, and the
MoQ agent skill via HTTP `Link` headers and `/.well-known/agent-skills/index.json`,
can read the full non-blog site in one request via `/llms-full.txt`, get curated
and dated guidance in `/llms.txt`, and receive clean `.md` pages free of leaked
UI prompts/swatches, unanimated SSR zero counters, and duplicate mobile/desktop
DOM blocks.

## Plan

Decided 2026-12-25 (maintainer delegated planning):
- ✅ Reach discovery parity with `doc.moq.dev` by emitting HTTP `Link` headers
  in `worker/index.ts` and 301-redirecting `/.well-known/agent-skills/*` to
  `https://doc.moq.dev/.well-known/agent-skills/*` (rejected: copying
  `moq/skills/moq/SKILL.md` into `moq.dev`'s build, which goes stale whenever
  the `moq` submodule lags).
- ✅ Emit `/llms-full.txt` from the built non-blog Markdown twins during Astro's
  `markdown` build hook and move historical blog posts under `## Optional` with
  dates in `/llms.txt` (rejected: bundling all 28 historical blog posts into
  `/llms-full.txt`, which bloats context with superseded 2022–2025 APIs; leaving
  `/llms-full.txt` absent).
- ✅ Add a `data-md-ignore` convention plus `[aria-live]` pruning in
  `src/lib/markdown.ts` while keeping accessible `<figcaption>` summaries and
  `<details>Data` tables (rejected: maintaining hand-written parallel `.md`
  sources).

Steps:

- `worker/index.ts`, `worker/index.test.ts`, and `public/_redirects`:
  - Emit HTTP `Link` headers on `200` `text/html` responses in `worker/index.ts`
    matching `doc.moq.dev`:
    - `<${markdownPath(url.pathname)}>; rel="alternate"; type="text/markdown"`
    - `</llms.txt>; rel="index"; type="text/plain"`
    - `<https://doc.moq.dev/.well-known/agent-skills/index.json>; rel="related"; type="application/json"`
  - Add `/.well-known/agent-skills/* https://doc.moq.dev/.well-known/agent-skills/:splat 301`
    to `public/_redirects` (since `/.well-known/*` is handled directly by
    Cloudflare Static Assets without invoking the Worker).
  - Cover the `Link` headers in `worker/index.test.ts` (including staging `NOINDEX`).
- `src/pages/llms.txt.ts` and `src/lib/pages.test.ts`:
  - Under `## Docs`, list direct canonical links to `doc.moq.dev/llms.txt`,
    `doc.moq.dev/llms-full.txt`, `doc.moq.dev/setup/agent.md`,
    `doc.moq.dev/concept/use-case/compare.md`, `doc.moq.dev/lib.md`, and
    `doc.moq.dev/bin/cli.md`, plus a link to `https://moq.dev/llms-full.txt`.
  - Group `moq.dev` pages into clear sections (`## Overview & Explainer`,
    `## Use Cases`, `## Live Demos`) instead of one flat alphabetical list.
  - Place blog posts under `## Optional` (per `llmstxt.org`) with `YYYY-MM-DD`
    dates and a one-line header note explaining that older posts reflect their
    publication date and `doc.moq.dev` is authoritative for current APIs.
- `astro.config.ts` and `src/lib/pages.test.ts`:
  - In the `markdown` integration's `astro:build:done` hook, emit
    `dist/llms-full.txt` by concatenating the built Markdown of all non-blog
    `moq.dev` pages (with `# moq.dev` header and pointer to
    `https://doc.moq.dev/llms-full.txt`), add `${SITE}/llms-full.txt` to
    `written` so the `llms.txt` link-completeness check validates it, and update
    `src/lib/pages.test.ts` to assert the new `llms.txt` structure and
    `/llms-full.txt` entry.
- `src/lib/markdown.ts`, `src/lib/markdown.test.ts`, and interactive components:
  - Drop `[aria-live]` and `[data-md-ignore]` elements in `content()` so
    live-region status prompts (`ui.tsx`) and animation-only DOM do not leak
    into `.md` files.
  - Mark interactive-only chrome and responsive duplicates with `data-md-ignore`:
    - `src/components/fanout/map.astro` (`sr-only` intro paragraph and canvas
      HUD container so `dist/index.md` drops the background-canvas description
      while preserving the Saronic production link and `# Real-time latency`
      heading),
    - `src/components/huh/ui.tsx` (controls bar / swatch legends / slider
      labels, keeping `<figcaption class="sr-only">` as the clean diagram
      summary),
    - `src/components/huh/tracks.tsx` (desktop/mobile live-total widgets and
      duplicate mobile viewer names),
    - `src/components/rind/quic.tsx` (unanimated SSR `0` lanes, keeping the
      headline and `<details class="data">` benchmark table).
  - On `src/pages/huh.astro`, ensure `<h1>` exposes plain text `"Huh?"` for
    screen readers and Markdown (rather than `# ![huh?](https://moq.dev/huh/huh.svg)`).
  - In `src/layouts/global.astro`, add a compact plain provenance line on blog
    posts noting that historical posts reflect their publication date and
    linking `https://doc.moq.dev` for current APIs.
- `scripts/check-pages.ts`:
  - Add checks asserting `dist/llms-full.txt` exists, `dist/index.md` omits the
    `FanoutMap` `sr-only` text (`Interactive live mesh:`) and includes
    `# Real-time latency and massive scale.` (without hiding the Saronic
    production link), `dist/huh.md` starts with `# Huh?` and contains no leaked
    UI chrome (`Click a tile`, `waiting on a lost packet`,
    `publisher max age 5 s`, `droneuplink`), and `dist/blog/rind.md` keeps its
    benchmark tables without the SSR `0` lane counters.
- Verify with `just ci` and inspect the built `dist/llms.txt`,
  `dist/llms-full.txt`, `dist/index.md`, `dist/huh.md`, and `dist/blog/rind.md`.

## Related

- [Retire stale orphan /source and /issues pages](/quest/m1/retire-orphan-source-and-issues.md) - removes stale orphan pages from `llms.txt` and `llms-full.txt`
- [Link moq.dev to doc.moq.dev answers for AI-agent evaluation questions](/quest/m1/agent-eval-links.md) - links `doc.moq.dev/concept/use-case/compare` and browser/stability docs
- [Monthly check of AI crawler and agent traffic to moq.dev](/quest/m2/agent-traffic.md) - measures whether `text/markdown` and `/llms.txt` fetches rise after discovery headers ship
