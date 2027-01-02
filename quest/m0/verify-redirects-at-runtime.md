# [XS] Verify public/_redirects at runtime in worker/check-dist.mjs

## Goal

`worker/check-dist.mjs` exercises every rule in `public/_redirects` end-to-end
through Cloudflare's local Wrangler asset router and Worker—including
`Accept: text/markdown` negotiation on redirected page paths and dot-path rules
that bypass `run_worker_first`—and `worker/README.md` documents the
`demo.moq.dev/demos.json` parity check added in `#516` and `#519`.

Non-goals: importing `scripts/check-links.ts` into Node-executed
`worker/check-dist.mjs` (keep Wrangler as an independent runtime oracle),
loosening `scripts/check-external-links.ts`'s live parity check, or adding
redirect requests to `scripts/deploy-smoke.ts`.

## Plan

Decided 2027-01-01 (orchestrator, audit `/quest-plan`): ✅ verify
`public/_redirects` directly in `worker/check-dist.mjs` as an independent
Wrangler runtime oracle rather than sharing `scripts/check-links.ts`'s parser
or adding 30+ live-edge requests to `scripts/deploy-smoke.ts` (rejected:
importing `scripts/check-links.ts` under Node; polling redirects on live edge).

Steps:

1. In `worker/check-dist.mjs` (after the 404/HEAD checks), read expected rules
   from `public/_redirects`, iterate every non-empty non-comment rule, expand
   trailing `/*` / `:splat` with a concrete path segment (e.g., `index.json`),
   send `request(source, Number(status))` against Wrangler serving `dir`
   (which already checks `X-Robots-Tag` for both `live` and `staging`), and
   assert `Location` equals the expected target.
2. Add an explicit runtime assertion that `GET /carla` with
   `Accept: text/markdown` returns `301` with `Location: /fleet.md` (proving
   `worker/index.ts`'s Markdown rewrite cooperates with `_redirects`, alongside
   dot-path redirects like `/og/page/carla.png` that bypass `run_worker_first`).
3. Verify fail-closed behavior with injected faults where the served response
   diverges from the expectation (e.g., mutating a status or target in the built
   `dist/_redirects` while expectations come from `public/_redirects`, and
   dropping `/carla.md` from `dist/_redirects` against the hardcoded `/carla`
   Markdown assertion) so `worker/check-dist.mjs` catches both static-asset and
   Worker-intercepted redirect regressions, then revert the injected faults.
4. Update `worker/README.md`'s Deploy and rollback section with one sentence
   noting that the post-deploy `external-links` job also verifies `/demo` parity
   against `demo.moq.dev/demos.json`.
5. Run `just ci` cleanly.
