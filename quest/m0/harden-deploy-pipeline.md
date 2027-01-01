# [S] Fix deploy-smoke convergence rollbacks and eliminate redundant CI deploys

## Goal

Cloudflare Worker deploys converge reliably across global/multi-isolate edge propagation without spurious automatic rollbacks (fixing `#507`), pushes to `main` that touch only `quest/` or non-build docs/tools do not trigger pointless Cloudflare builds or Worker promotions, and `.github/workflows/deploy.yml`'s post-promotion `external-links` job reuses built inputs from `deploy` instead of running a second full checkout, submodule init, `bun install`, and `just build`.

Non-goals: weakening preview-smoke or post-promotion regression detection (real 5xx, wrong headers, missing routes, or broken assets must still roll back), making `external-links` participate in rollback, or changing `release` deploy semantics.

## Plan

In deploy run `53165527955` (on `#506`, a 2-line `quest/` edit), `wrangler versions deploy` promoted version `386c9e5e` at `16:27:12Z`, `waitForVersion()` saw one matching `GET /` immediately, and `runPass()` then hit ~40 routes serially (~6s/pass). Stale `X-Worker-Version` responses from not-yet-converged isolates drained from 17 → 4 → 12 → 7 → 1 (`/blog/2027/`) over 33.5s, exceeded `--wait-ms 30000`, and rolled back a healthy deploy. Meanwhile 7 of 19 commits (37%) in the 35h window were `quest/`-only yet still ran full builds, no-op Worker uploads, and a second full build in `external-links`.

Decided 2027-01-01 (maintainer, audit `/quest-plan`): ✅ fix `deploy-smoke.ts` convergence/concurrency, skip deploys on `quest/` and non-build doc/tool-only pushes, and stop rebuilding `dist/` in `external-links` in one `m0` quest (rejected: fixing convergence only while keeping quest-only deploys; dropping public `X-Worker-Version` checks).

Steps:

1. **Harden `scripts/deploy-smoke.ts` and `justfile` convergence**:
   - Run route, representation, and asset checks in `runPass()` with bounded concurrency (matching `check-external-links.ts`'s worker-pool pattern) so a full pass finishes in ~1–2s instead of ~6s.
   - Widen `justfile`'s `--wait-ms` on public post-promotion smoke (e.g. `120000`, keeping preview smoke fast with `--wait-ms 0`), keep retrying **all** pass failures until the `--wait-ms` deadline (a stale isolate returns not only old `X-Worker-Version` headers but also HTTP 404 for newly added pages and hashed assets, and `checkAssets` does not read `X-Worker-Version`), and avoid printing the final failure twice when `runSmoke` throws.
   - Add fake-origin tests in `scripts/deploy-smoke.test.ts` proving:
     - Multi-isolate version skew (where `/` initially returns the new version while other routes keep returning the previous version for several passes) converges cleanly without failing.
     - A stale isolate returning HTTP 404 for a newly added page and a newly hashed asset during rollout converges once isolates update instead of failing early.
     - Persistent stale version or persistent HTTP/header regressions (e.g., 500, wrong `Content-Type`, missing `noindex` on staging) past the deadline still fail loudly and trigger rollback.
2. **Skip non-deploy pushes safely in `.github/workflows/deploy.yml`**:
   - Ignore paths that never affect the built Astro site or Cloudflare Worker (`quest/**`, `AGENTS.md`, `VISION.md`, `README.md`, `worker/README.md`, `tools/**`, `.claude/**`, `.agents/**`) via `paths-ignore` on `on.push` so quest/doc-only pushes do not spin up runners.
   - Update both `early-tip` and `tip` checks in `.github/workflows/deploy.yml` so a queued/running site deploy is treated as superseded **only** when the commits in `$GITHUB_SHA...$tip` touch at least one non-ignored (deployable) path (treating a truncated compare list as superseded so an older queued run cannot overwrite a newer large push out of order, or comparing via local git history in `tip`). Otherwise a quest-only commit landing behind a site commit would silently cancel the site deploy with no replacement run.
   - Extract or test the path/supersede decision logic (e.g., a small script/unit test) covering `site-only`, `quest-only`, `site -> quest` (must NOT supersede site), `site -> quest -> site` (supersedes first site), and `release` merges.
3. **Eliminate the duplicate build in `external-links`**:
   - In the `deploy` job (when `steps.tip.outputs.current == 'true'`), bundle `scripts/check-external-links.ts` with `bun build --target=bun` (inlining its `entities` dependency into a standalone JS file) and upload that bundle plus the minimal built inputs (`dist/llms.txt`, non-blog `dist/**/*.html` and `dist/**/*.md`, and `public/_redirects`) as a short-retention GitHub Actions artifact; also pass the pinned Bun version as a `deploy` job output (or include `package.json` in the artifact and download it before `setup-bun`).
   - Update `external-links` to only run `download-artifact` + `setup-bun` (using that pinned Bun version) + the bundled script — no repo checkout, no submodules, no `bun install` (which would fail on missing `demos/*` workspaces without submodules), and no second Astro build.
   - Confirm `external-links` remains a separate post-deploy job so third-party outages still alert via `alert.yml` without invoking `deploy-version` rollback.
4. **Update deploy documentation**:
   - Update `worker/README.md` and `README.md` where they say every push to `main` deploys staging to note that pushes touching only `quest/`, docs, or `tools/` skip automatic deploys.
5. **Verify**:
   - Run `just ci` cleanly (including `scripts/deploy-smoke.test.ts` and the supersede-order unit tests).
   - Confirm the bundled `check-external-links` script runs standalone outside `node_modules` against the uploaded file subset, and confirm `bun scripts/deploy-smoke.ts` passes against injected multi-isolate skew + stale-isolate 404s and fails on a persistent 500.

## Closes

- [#507](https://github.com/moq-dev/moq.dev/issues/507)

## Related

- [/quest/m0/fix-demo-stage-link-and-external-probes.md](/quest/m0/fix-demo-stage-link-and-external-probes.md) - extends `scripts/check-external-links.ts` to cover `demo.moq.dev` and `bench.moq.dev`
