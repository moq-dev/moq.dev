# [S] Fix Worker edge-case bugs and close deploy, link, and OG verification gaps

## Goal

The Cloudflare Worker, build-time OG verifier, external link probe, and deploy smoke suite handle HTTP/URL edge cases cleanly and mechanically prove their parsers and deployed routes:

- `worker/index.ts` and `src/lib/site.ts`:
  - `HEAD` requests to missing paths return `404` with an empty body instead of fetching `GET /404` and returning HTML body bytes.
  - `markdownPath()` collapses repeated slashes so inputs like `///` or `//blog//` never emit protocol-relative `Link: <//.md>` headers or malformed asset lookups; proven with a property test.
  - `/voice/token` routes through `finalize()` so every Worker response carries `X-Worker-Version` and staging `X-Robots-Tag: noindex` (removing the `/voice/token` exemption in `worker/check-dist.mjs`).
  - `prefersMarkdown()` / `quality()` follows RFC 9110 §12.5.1 when duplicate media ranges of equal specificity appear (choosing the highest `q` rather than first-match-wins), with the oracle in `worker/index.test.ts` updated accordingly.
  - `worker/vanity.test.ts` adds seeded property tests covering prefix collisions, subpackages, queries, and redirect targets (and documents the `wrangler.jsonc` dotless-path invariant).
- `scripts/check-og.ts`:
  - Enforces `url.origin === SITE` before mapping `og:image` / `twitter:image` to `dist/`, closing the off-origin bypass.
  - Parses `<meta>` tags with Bun's `HTMLRewriter` + `decodeHTMLAttribute` instead of a brittle attribute-order regex.
  - Proves `dimensions()` (PNG, JPEG, GIF, WebP `VP8 `/`VP8L`/`VP8X`) in `scripts/check-og.test.ts` with seeded property/fuzz tests covering valid headers across all 4 formats/variants, JPEG progressive/restart/`0xFF`-padded segments, and adversarial/truncated byte buffers.
- `scripts/deploy-smoke.ts` and `scripts/check-external-links.ts`:
  - `scripts/deploy-smoke.ts` discovers non-blog HTML routes (plus the latest blog post and built metadata endpoints) from `--dist` instead of maintaining a hardcoded `CRITICAL_ROUTES` subset that omits 4 use-case pages and drifts on route renames.
  - `scripts/deploy-smoke.ts` checks `/voice/token` safely on deployed Workers without consuming `VOICE_RATE_LIMIT` (`GET` → `405` + `Allow: POST`, non-JSON `POST` → `415`, plus staging `POST` JSON `{}` → `503`, verifying `X-Worker-Version`).
  - `scripts/check-external-links.ts` cancels response bodies on `GET` probes and scans all non-blog built pages (not only `dist/index.html`, `dist/llms.txt`, and `public/_redirects`), decoding HTML entities before extracting URLs.

Non-goals: changing `wrangler.jsonc` `run_worker_first` asset-bypass rules, running external probes inside rollback-gating `deploy-smoke.ts`, or editing `@moq/demo-voice/worker` upstream.

## Plan

Decided 2026-12-31 (audit `/quest-plan`, Orchestrator): ✅ fix the verified Worker edge cases (`HEAD` 404, multi-slash `markdownPath`, `/voice/token` `finalize()`, `Accept` duplicate-range quality) together with the build/deploy verifier gaps (`check-og` origin/HTMLRewriter/fuzzing, `deploy-smoke` dist-derived routes + rate-limit-safe `/voice/token` probe, `check-external-links` body cancel + full non-blog coverage) in one cohesive `[S]` quest (rejected: splitting each tiny verifier bug into separate `[XS]` quests; probing live `/voice/token` with JSON `{}` which would trip `VOICE_RATE_LIMIT`'s 2/min limit during deploy retries).

Steps:

1. **Harden `src/lib/site.ts`, `worker/index.ts`, and `worker/vanity.test.ts`**:
   - In `src/lib/site.ts:7-9`, normalize repeated slashes in `markdownPath()` (`pathname.replace(/\/+/g, "/").replace(/\/$/, "") || "/index"`, ensuring the result always starts with a single `/` and ends with `.md`).
   - In `worker/index.ts:29`, return `finalize(await ticket(request, env), env)` for `/voice/token`, and remove the `if (path !== "/voice/token")` exemption in `worker/check-dist.mjs:25` (still verifying `X-Robots-Tag: noindex` on staging and unset on live).
   - In `worker/index.ts:68-69`, preserve `request.method` on the `/404` fallback (or pass `request.method === "HEAD" ? null : missing.body`) so `HEAD /missing` returns `404` with no body.
   - In `worker/index.ts:81-94`, change `quality()` so non-matching ranges are still skipped while equal-rank matches keep the maximum quality (`if (rank < 0 || rank < best.rank) continue; ... if (rank > best.rank || q > best.q) best = { rank, q };`), and update the seeded oracle and unit tests in `worker/index.test.ts` (including bare `Accept: text/html` and `Accept: application/json` without wildcards).
   - Add unit/property tests for `markdownPath()` (single-slash prefix, `.md` suffix, repeated slashes), `HEAD` 404 empty body, `/voice/token` `X-Worker-Version` + staging `X-Robots-Tag`, and seeded `vanity()` paths in `worker/vanity.test.ts`.
2. **Harden and fuzz-test `scripts/check-og.ts`**:
   - In `scripts/check-og.ts:37-45`, replace the `<meta>` regex in `metas()` with `HTMLRewriter` + `decodeHTMLAttribute` (matching `scripts/check-pages.ts`).
   - In `scripts/check-og.ts:151`, reject `url.origin !== SITE` before joining `url.pathname` with `DIST`.
   - Export `metas` and `checkImage` (or a pure `checkImage` taking `dist`) as needed and add tests in `scripts/check-og.test.ts` for off-origin `og:image`, reversed `<meta>` attribute order, HTML entities, and seeded/adversarial binary header tests for `dimensions()` across PNG, JPEG (`SOF0`/`SOF2`, `0xFF` fill bytes, `RST` markers, corrupt/truncated lengths), GIF (`GIF87a`/`GIF89a`), and WebP (`VP8 `, `VP8L`, `VP8X`, truncated chunks, zero dimensions).
3. **Eliminate hardcoded route drift in `scripts/deploy-smoke.ts` and fix `scripts/check-external-links.ts`**:
   - In `scripts/deploy-smoke.ts`, derive routes to check from `options.dist` (every non-blog built HTML page + the newest built blog post + built `/llms.txt`, `/llms-full.txt`, `/blog.json`, `/sitemap.xml`, `/rss.xml`, `/layout/og.png`), falling back to `CRITICAL_ROUTES` only when `options.dist` is empty or has no HTML files, and normalize any Windows path separators in `builtAssetPaths()` plus case-insensitive `.wasm` MIME matching.
   - Add a rate-limit-safe `checkVoiceToken()` pass to `scripts/deploy-smoke.ts`: `GET /voice/token` → `405` with `Allow: POST`, `POST /voice/token` with `Content-Type: text/plain` → `415`, and on `staging` `POST /voice/token` with `Content-Type: application/json` `{}` → `503` `{ error: "unconfigured" }`, verifying `X-Worker-Version` and `checkRobots` on each without touching `VOICE_RATE_LIMIT` on live.
   - Update `scripts/deploy-smoke.test.ts` to cover dist-derived route discovery and the `/voice/token` smoke checks.
   - In `scripts/check-external-links.ts:129-135`, call `await response.body?.cancel()` on every `HEAD` and `GET` probe response before returning. Update `readInputs()` (`:167-178`) to scan `dist/llms.txt`, `public/_redirects`, and every built non-blog Markdown or HTML file under `dist/` (decoding HTML entities when reading HTML, while excluding frozen `/blog/*` posts), and add tests in `scripts/check-external-links.test.ts`.
4. **Verify**: run `just ci` cleanly (including all unit/property tests, live + staging builds, `check-og`, `check-pages`, Wrangler dry-run, `worker/check-dist.mjs`, and Chromium smoke).

## Related

- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - dist-derived routes in `deploy-smoke.ts` automatically track `/carla` → `/fleet` without manual edits
- [/quest/m2/mount-stage-demo.md](/quest/m2/mount-stage-demo.md) - dist-derived routes in `deploy-smoke.ts` automatically cover `/stage`
