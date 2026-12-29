# [M] Switch deploy.yml to smoke-checked Cloudflare versions with rollback

## Goal

`.github/workflows/deploy.yml` replaces blind `wrangler deploy` with versioned,
smoke-verified Cloudflare Worker rollouts and fast rollback on both `staging`
(`new.moq.dev`) and `live` (`moq.dev`), plus a post-deploy external `doc.moq.dev`
link probe:

- Deploys upload a candidate Worker version (`wrangler versions upload`), run an
  automated HTTP smoke suite against the candidate preview URL before shifting
  traffic, promote to 100% (`wrangler versions deploy`), and re-verify the
  public hostname—automatically rolling back to the previous live version if the
  post-promote check fails.
- A 1-command `just rollback <staging|live>` recipe rolls back to the prior
  Cloudflare Worker version cleanly from a workstation or incident run.
- After deploy succeeds, a non-blocking alert-wired external probe checks every
  concrete `https://doc.moq.dev/...` URL referenced by `src/pages/llms.txt.ts`,
  `src/pages/index.astro`, and `public/_redirects` plus reachability of the
  mode's configured `moq.pub`/`moq.watch` embed origins, surfacing failures
  through `.github/workflows/alert.yml` without adding network flakiness to
  local `just ci` or rolling back `moq.dev` on third-party outages.
- Keeps the manual `main` → `release` branch gate for now; once staging and live
  versioned deploys + rollback prove reliable, a follow-up decision can collapse
  the manual `release` ceremony.

Non-goals: collapsing the `release` branch in this quest, changing the `early-tip`
/ `tip` supersede guards or `concurrency` queue, or adding `actions/cache` back
to `deploy.yml`.

## Plan

Decided 2026-12-29 (maintainer): ✅ switch `deploy.yml` to smoke-checked
versioned Cloudflare deploys (`wrangler versions upload` → preview smoke →
`wrangler versions deploy` + auto-rollback + `just rollback`) and add a
post-deploy `doc.moq.dev` link probe, keeping the manual `main` → `release` gate
until proven (rejected: collapsing `release` immediately; keeping blind
`wrangler deploy`).

Steps:

- **Write `scripts/deploy-smoke.ts` (blocking HTTP smoke suite for `moq.dev` itself)**:
  - Take `--base <url>` and `--mode <staging|live>`.
  - Keep blocking/rollback checks strictly scoped to `moq.dev`'s own routes,
    headers, Worker behavior, and static assets so a transient outage on an
    external origin never rolls back a healthy `moq.dev` deploy.
  - Verify critical routes return `200`: `/`, `/demo`, `/huh`, `/boy`,
    `/carla`, `/voice`, `/watch`, `/publish`, `/robotics`, `/ai`, `/blog`,
    `/blog/rind`, `/llms.txt`, `/llms-full.txt`, `/blog.json`, `/sitemap.xml`,
    `/rss.xml`, `/layout/og.png`.
  - Verify Worker behavior on the deployed endpoint:
    - `Accept: text/markdown` on `/` and `/blog/rind` returns `200` with
      `content-type: text/markdown` and `Vary: Accept`.
    - `Accept: text/html` returns `200` HTML with `Vary: Accept` and the three
      `Link` headers (`.md` alternate, `/llms.txt` index, agent-skills catalog).
    - `/moq?go-get=1` and `/moq-ffi?go-get=1` return `go-import` meta tags.
    - Missing path `/__smoke-404__` and missing `/_astro/__smoke-404__.js`
      return `404` HTML without `Cache-Control: immutable`.
    - `X-Robots-Tag: noindex` is present on every response in `staging` mode and
      absent in `live` mode.
    - Key `/assets/*.js` and `/assets/*.wasm` files referenced by built HTML
      return `200` with `text/javascript` and `application/wasm`.
- **Write `scripts/check-external-links.ts` (non-blocking post-deploy external probe)**:
  - Extract unique `https://doc.moq.dev/...` URLs from `dist/llms.txt`,
    `dist/index.html`, and `public/_redirects` (expanding `:splat` placeholders
    such as `https://doc.moq.dev/.well-known/agent-skills/:splat` to a concrete
    target like `index.json` rather than requesting literal `:splat`), plus the
    mode's configured embed origins (`moq.pub`/`moq.watch` on `live`,
    `new.moq.pub`/`new.moq.watch` on `staging`) for reachability (`200`).
  - `HEAD`/`GET` each with bounded concurrency and a clear timeout, alerting
    via `.github/workflows/alert.yml` on non-2xx/3xx status without rolling
    back `moq.dev`.
- **Upgrade `justfile`, `.github/workflows/deploy.yml`, `AGENTS.md`, and `.claude/settings.json`**:
  - Confirm `wrangler.jsonc` enables `preview_urls` (or verify `wrangler versions upload`
    output parsing with Wrangler 4.x) and verify the `CLOUDFLARE_API_TOKEN`
    permissions cover `versions upload` / `versions deploy` / `versions list`.
  - Add `just deploy-version <env>` (upload → parse preview URL & version ID →
    run `scripts/deploy-smoke.ts` on preview URL → capture current active
    version ID → `wrangler versions deploy <new>@100%` → re-run smoke on the
    public URL → auto-rollback to previous version ID on failure) and
    `just rollback <env>` (re-deploys the prior version via `wrangler rollback`
    or `wrangler versions deploy`).
  - Update `.github/workflows/deploy.yml` to run the versioned deploy flow while
    preserving `early-tip`, `tip`, and `concurrency` guards, and run
    `scripts/check-external-links.ts` in a follow-up step/job wired into
    `.github/workflows/alert.yml` (add `release` branch to `alert.yml` if needed
    so live deploy failures alert too).
  - Extend `AGENTS.md`'s deploy rule and `.claude/settings.json`'s `ask` list
    to cover `just rollback*`, `wrangler rollback*`, and
    `wrangler versions deploy*` alongside `just deploy*` and `wrangler deploy`,
    and document `just rollback` and the versioned deploy flow in `README.md`.
- Verify:
  - Test `scripts/deploy-smoke.ts` against a local `wrangler dev` instance for
    both `live` and `staging` expectations (including negative tests with a
    missing `X-Robots-Tag` or broken Markdown header).
  - Run `actionlint` and `zizmor` on `.github/workflows/deploy.yml` and
    `.github/workflows/alert.yml`, plus `just ci`.
  - After merging to `main`, verify the staging `deploy.yml` run uploads a
    version, smoke-checks the preview URL, promotes to `new.moq.dev`, and passes
    the `doc.moq.dev` link probe.

## Related

- [/quest/m0/drop-deploy-bun-cache.md](/quest/m0/drop-deploy-bun-cache.md) - also edits `.github/workflows/deploy.yml`
- [/quest/m0/verify-dist-staging-and-worker.md](/quest/m0/verify-dist-staging-and-worker.md) - local `just ci` counterpart checks
- [/quest/m0/verify-release-embeds-and-media.md](/quest/m0/verify-release-embeds-and-media.md) - current manual pre-release gate before `main` → `release`
