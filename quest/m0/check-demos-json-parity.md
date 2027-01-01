# [S] Enforce demo.moq.dev/demos.json parity on /demo in post-deploy checks

## Goal

The post-deploy `external-links` job (`scripts/check-external-links.ts`)
mechanically verifies the `AGENTS.md` demo parity rule: every functional demo
listed in `https://demo.moq.dev/demos.json` is listed on `/demo`
(`dist/demo/index.html`), and no retired demo lingers on `/demo`, alerting via
`.github/workflows/alert.yml` without ever blocking or rolling back a healthy
`moq.dev` Worker deploy.

Non-goals: fetching `demo.moq.dev/demos.json` during `just ci` or `astro build`
(builds and `just ci` stay offline and deterministic), moving this check into
the rollback-triggering `deploy-smoke.ts` gate, or scraping upstream docs.

## Plan

Decided 2027-01-01 (maintainer, backlog audit `/quest-plan`): ✅ automate the
`AGENTS.md` demo-list parity rule in the existing non-blocking post-deploy
`scripts/check-external-links.ts` probe rather than relying on manual checks
(rejected: leaving parity prose-only after `#492`/`#510` already drifted;
making builds depend on live network fetches).

Design (settled):

- **Where it runs**: inside `scripts/check-external-links.ts` (bundled by
  `just link-probe` and run by `.github/workflows/deploy.yml`'s non-blocking
  `external-links` job). `just link-probe` already copies `dist/demo/index.html`
  into the artifact, so no workflow checkout is added.
- **How `/demo` cards are extracted**: parse `dist/demo/index.html` (using
  `HTMLRewriter`, matching `scripts/check-pages.ts`) for the demo card links
  above `## Build Your Own` (i.e. inside the first demo-list container, or
  every `<main>` link before `#cli`, excluding `#...` fragment anchors and
  `https://demo.moq.dev` header intro links; mark the demo list container in
  `src/pages/demo.mdx` with a clean semantic attribute such as `data-demo-list`
  if that makes extraction unambiguous and self-documenting, and allow
  `data-demo-local` on a card for future non-`demos.json` mounts like `/lab`).
- **How `demos.json` URLs match `/demo` links** (pure, hardcoded-name-free
  canonicalization):
  - `https://moq.dev/<path>` matches local `/<path>` (ignoring trailing slash).
  - `https://demo.moq.dev/<slug>` matches either `https://demo.moq.dev/<slug>`
    or local `/<slug>` (so cutting Fleet over from `https://demo.moq.dev/fleet`
    to `/fleet` in `#497` stays valid with zero mapping edits).
  - `https://moq.watch/<project>/<name>` matches `/watch?project=<project>&name=<name>`
    or `https://moq.watch/<project>/<name>` (works for both `bbb.hang` and
    future `tos.hang`).
  - `https://moq.pub/` matches `/publish` or `https://moq.pub/`.
  - Any other origin (e.g. `https://hang.live/`) matches its normalized
    origin + pathname.
- **Bidirectional parity check**:
  - Fail with `::error::` if fetching `https://demo.moq.dev/demos.json` returns
    non-2xx, invalid JSON, or an empty/malformed array (fail closed).
  - Fail with `::error::` if any entry in `demos.json` has no matching card
    link in `dist/demo/index.html` ("missing from /demo").
  - Fail with `::error::` if any card link in `/demo`'s demo list (without
    `data-demo-local`) matches no entry in `demos.json` ("retired from
    demo.moq.dev").
- **Tests (proof)**:
  - Add unit tests in `scripts/check-external-links.test.ts` covering: exact
    parity pass (including `/fleet` matching `https://demo.moq.dev/fleet`,
    `/watch?project=demo&name=tos.hang` matching `https://moq.watch/demo/tos.hang`,
    `/publish` matching `https://moq.pub/`, and `data-demo-local` opt-out),
    injected missing demo failure, injected retired/extra demo failure, and
    injected malformed/non-200 `demos.json` failure.
  - Update `scripts/link-probe.test.ts` so the bundled `link-probe` artifact
    test exercises the `demos.json` parity check too (mocking
    `https://demo.moq.dev/demos.json` in its preload script and verifying a
    parity mismatch exits non-zero).
- **Verification**:
  - Run `just ci` cleanly.
  - Run `bun scripts/check-external-links.ts live dist` against the real live
    `https://demo.moq.dev/demos.json` and confirm parity passes cleanly on the
    current site.
