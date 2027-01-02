# [S] Cut duplicate staging Astro build, Worker crawl, mobile smoke loops, and Vite test boots

## Goal

A single `just ci` run builds the site once (`live`) instead of twice (`live` + `staging`), drops peak memory comfortably below `quest gate`'s 4 GiB default, keeps `wrangler deploy --env live --dry-run && node worker/check-dist.mjs` fast with a representative-route Worker check in parallel with `_smoke`, keeps mobile Playwright checks fast without duplicating desktop stateful motion loops, and moves `sitemap.xml` / `llms.txt` / `blog.json` output checks from Vite-booting unit tests into `scripts/check-pages.ts` — cutting full-CI CPU by ~40% (108.5 CPU-s → ~60–65 CPU-s) with zero loss of invariant coverage.

Non-goals: adopting `quest.toml` path-scoped tasks or remote caching ([/quest/m0/quest-toml-task-ci.md](/quest/m0/quest-toml-task-ci.md)), changing `deploy.yml` `paths-ignore` ([/quest/m0/trim-deploy-triggers.md](/quest/m0/trim-deploy-triggers.md)), dropping the `demos` submodule ([/quest/m0/drop-demos-submodule.md](/quest/m0/drop-demos-submodule.md)), or weakening protocol/oracle tests in `src/components/huh/*.test.ts`, `src/components/voice/sim.test.ts`, or `src/components/home/relays.test.ts`.

## Plan

Measured baseline on `d60a053` (`just ci`: 20.8s wall, **108.5 CPU-s**, 2.8–4.6 GiB RSS across 301 local `quest gate` runs / 1.64 CPU-hrs in 14d):

- `astro build --mode live`: 9.23s wall, 32.51 CPU-s, 1.52 GB RSS
- `astro build --mode staging`: 12.11s wall, 31.25 CPU-s, 1.49 GB RSS
- `scripts/smoke.ts`: 7.54s wall, 13.42 CPU-s (+ Chromium RSS); mobile repeats desktop stateful motion loops (`mobile /blog/webrtc-is-still-the-problem` 3.18s, `mobile /blog/rind` 1.49s, `mobile /` 1.42s, `mobile /huh` 1.05s)
- `worker/check-dist.mjs`: 4.66s wall, 7.69 CPU-s (0.6s startup + 3.1s for 137 requests per env = 272 total, including 180 full-body HTML/MD page fetches)
- `wrangler deploy --env live --dry-run`: 2.80s wall, 2.09 CPU-s (serial before `worker/check-dist.mjs`)
- `src/lib/pages.test.ts` (0.57s) + `src/lib/blog.test.ts` (0.17s): two separate Vite dev-server boots (`createServer`) solely for `import.meta.glob` on routes already emitted into `dist/`

Decided 2027-01-02 (orchestrator, `/quest-plan` via adversarial advice): ✅ drop `astro build --mode staging` from `just ci` entirely instead of maintaining a brittle mode-sensitive file glob, pair it with a staging `_headers` hardlink overlay in `worker/check-dist.mjs`, a fast `.env.staging`/`.env.live` unit test, and `bun scripts/check-pages.ts "$MODE" dist` inside `deploy.yml` before upload so staging still fails closed before promotion (rejected: keeping a duplicate 31 CPU-s / 1.5 GB Astro build on every site PR; maintaining a hand-edited mode-sensitive glob that would miss new `import.meta.env` readers).

Decided 2027-01-02 (orchestrator, `/quest-plan` via adversarial advice & review): ✅ keep `wrangler deploy --env live --dry-run && node worker/check-dist.mjs` serialized as one chain in parallel with `_smoke`, preserving the `#521`/`#528` fail-fast guard so a broken Worker import fails in `--dry-run` instead of hanging `unstable_dev` (rejected: deleting `--dry-run`, which also validates deploy-only `wrangler.jsonc` fields; running `--dry-run` in parallel with `check-dist.mjs`, which reintroduces the `unstable_dev` hang while saving ~0s wall once `check-dist.mjs` samples routes).

Steps:

1. **Drop duplicate staging Astro build from `just _pages` and fail closed in `deploy.yml`**:
   - In `justfile` (`_pages`), build only `live` (`just build live` + `bun scripts/check-pages.ts live dist`) and drop the parallel `just build staging .tmp/dist-staging` + `check-pages.ts staging` build. (Also check whether `cache-per-output` in `astro.config.ts` is still worth keeping as a cheap guard for concurrent local builds — fine to keep since it costs 0ms.)
   - In `.github/workflows/deploy.yml`, run `bun scripts/check-pages.ts "$MODE" dist` immediately after `just build "$MODE"` (0.47s) so every `main` push validates staging canonicals, `kixel.wtf`, `new.moq.pub`, `new.moq.watch`, and `_headers` `noindex` before uploading to Cloudflare.
   - Add a fast unit test (e.g. in `src/lib/robots.test.ts` or a dedicated `src/lib/env.test.ts`) verifying `.env.live` and `.env.staging` parse cleanly with valid HTTPS URLs, expected live vs staging hostnames, and no accidental live origins in `.env.staging` (or staging origins in `.env.live`).

2. **Decouple `worker/check-dist.mjs` from `.tmp/dist-staging` and sample representative routes**:
   - In `worker/check-dist.mjs`, create the staging assets directory as a cleaned-up temp dir under the repo's `.tmp/` (same filesystem as `dist/`, avoiding cross-device `EXDEV` errors from `os.tmpdir()`), recursively hardlink (`linkSync`) every file from `dist/` **except `_headers`**, and write a fresh staging `_headers` file via `headersFor("staging", liveHeaders)` (never overwriting a hardlinked `_headers`, which would mutate `dist/_headers`'s shared inode and break the concurrent live check or a subsequent `just deploy-version live`).
   - Instead of fetching all 45 HTML + 45 `.md` pages × 2 envs (180 fetches), test every distinct route shape through both `live` and `staging` Workers: root (`/`), a top-level page with and without trailing slash (`/huh/` and `/huh`), directory index (`/blog/`), and a nested blog post with and without trailing slash (`/blog/rind/` and `/blog/rind`) — each with both `Accept: text/html` and `Accept: text/markdown` (`scripts/check-pages.ts` already verifies every `.html`/`.md` pair on disk, and `astro.config.ts` + `worker/index.test.ts` prove `run_worker_first` statically).
   - Keep full coverage of `/_astro/*.js`, `/assets/*.{js,wasm}`, `/_astro/missing.js` 404, `HEAD /missing` 404, every rule in `public/_redirects`, `/carla` `Accept: text/markdown` → `/fleet.md`, Go vanity imports (`/moq`, `/moq-ffi`), and `/voice/token` (405/415/503/403).
   - Keep `wrangler deploy --env live --dry-run --outdir .tmp/wrangler-check && CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_SEND_METRICS=false node worker/check-dist.mjs` serialized as one chain in `justfile` (`_pages`) running in parallel with `_smoke` (total chain drops from ~7.5s to ~4.0s, under `_smoke`'s ~4.5s wall time, while preserving fail-fast bundling checks before `unstable_dev` starts).

3. **Deduplicate stateful motion loops on mobile in `scripts/smoke.ts`**:
   - Keep all 18 pages checked on both `desktop` (`1280×800`) and `mobile` (`390×844`) for layout (`horizontalOverflow`, `navOverlap`), custom-element shadow-DOM mount, `NO_TRANSPORT_PAGES`, capture-before-click, `/publish` iframe source, and zero `pageerror` / `console.error` / same-origin 4xx+ responses.
   - Gate the stateful motion-toggle / reload / `<Quic>` / `<Build>` / 7-diagram Pause-Play loops (`/`, `/huh`, `/blog/rind`, `/blog/webrtc-is-still-the-problem`) on `viewport.name === "desktop"` (mobile uses DOM `.click()` rather than touch hit-testing, so repeating the exact same JS state-machine loops at 390×844 adds ~5.5s of browser CPU with no extra coverage).
   - Adjust `PRIORITY_PAGES` / job sorting so the 4 desktop stateful pages always launch first in the worker pool.

4. **Move `sitemap.xml`, `llms.txt`, and `blog.json` output verification into `scripts/check-pages.ts`**:
   - Move the assertions from `src/lib/pages.test.ts` (the `vite.createServer` test) and `src/lib/blog.test.ts` into `scripts/check-pages.ts`, reading the real built `dist/sitemap.xml`, `dist/llms.txt`, and `dist/blog.json` against `src/pages/**/*.{astro,mdx}` (validating the actual shipped artifacts in ~2ms instead of booting two Vite dev servers).
   - Keep `src/lib/pages.test.ts`'s fast pure unit/property tests (`jsonLd` and the 1,000-round `layoutProps` test) and delete `src/lib/blog.test.ts`.
   - Inject one fault each in `sitemap.xml` / `llms.txt` / `blog.json` (and in `worker/check-dist.mjs`'s staging `_headers` overlay) to verify the updated checks fail closed before reverting the injected faults.

5. **Verify and record before/after measurements**:
   - Measure wall time, CPU time (`user+sys`), and peak RSS for `just ci`, `just test`, `_smoke`, and `worker/check-dist.mjs` via `/usr/bin/time -v` (through `quest gate`) and record the before/after numbers in the PR's `## Validation`.

## Related

- [/quest/m0/quest-toml-task-ci.md](/quest/m0/quest-toml-task-ci.md) - wires the cleaned-up single-build CI graph into `quest.toml` path-scoped cached tasks
- [/quest/m0/trim-deploy-triggers.md](/quest/m0/trim-deploy-triggers.md) - stops `deploy.yml` from running on Nix/CI/config-only commits
- [/quest/m0/drop-smoke-workarounds.md](/quest/m0/drop-smoke-workarounds.md) - also edits `scripts/smoke.ts` once `@moq/net >= 0.22.4` publishes
