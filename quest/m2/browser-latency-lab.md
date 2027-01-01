# [S] Mount the upstream MoQ latency lab at /lab

## Goal

`moq.dev/lab` hosts the importable lab element from `moq-dev/moq` over private
`/try` tokens, letting any visitor measure real glass-to-glass MoQ latency,
compare two per-viewer delay budgets side by side on one broadcast, and watch
upload drop to zero when the viewers pause, with no install or camera
permission.

Non-goals: a second lab implementation in this repo, publishing hardcoded
latency claims, new Worker routes, or bufferbloat, which
[bench.moq.dev](https://bench.moq.dev) covers.

## Plan

Decided 2026-12-25 (maintainer): ✅ build the lab once upstream in
`moq-dev/moq` as an importable element and mount it here over private `/try`
tokens (rejected: a duplicate local lab in `moq.dev`; closing
[#384](https://github.com/moq-dev/moq.dev/issues/384) as a duplicate). This
replaces the earlier plan to build the canvas source, barcode, and viewers in
this repo. Fix lab bugs upstream.

Decided 2026-12-25 (maintainer): ✅ drop both the WebTransport vs WebSocket
toggle and the optional camera source, so `/lab` stays on latency, two-viewer
delay budgets, and pull-on-demand zero upload; the planned upstream status strip
still shows the active transport (rejected: keeping the transport toggle;
keeping both).

Steps:

- Add the published lab package from npm to `package.json` and regenerate
  `bun.lock`.
- Use a small `POST /v1/try/token` helper against `PUBLIC_API_URL` (or an
  exported helper from published `@moq/demo-ui`, never a git submodule). Return
  the name, separate publish and watch URLs using their respective tokens, and
  the expiry as a `Date`. The publish token cannot subscribe. All environments
  use the v1 API with an ISO date string for `expiresAt`.
- Add `src/pages/lab.mdx` and a client-only component matching
  `src/components/boy.astro` / `src/components/fleet.astro` (`assets("/assets/")`
  and the publish and watch support elements):
  - Loading the page mints nothing and opens no connection. A **Start** button
    mints the broadcast and mounts the element with its publish URL, watch URL,
    and name.
  - **Stop**, leaving the page, or token expiry (one hour) removes
    the element and returns to **Start**. A refused mint shows its error.
- Link `/lab` from `src/pages/demo.mdx` (marked `data-demo-local` if the
  `demos.json` parity check from
  [/quest/m0/check-demos-json-parity.md](/quest/m0/check-demos-json-parity.md)
  has landed, since `/lab` comes from `moq-dev/moq` rather than
  `demo.moq.dev/demos.json`), add `"/lab"` to `DEMOS` in `src/pages/llms.txt.ts`,
  add `"/lab"` to `PAGES` and `NO_TRANSPORT_PAGES` in `scripts/smoke.ts` (so
  zero connections before **Start** is mechanically enforced in CI), and add
  its OG card with existing art to `PAGES` in
  `src/pages/og/[kind]/[slug].png.ts`. Keep the copy factual, with no taglines
  or latency numbers.
- Verify in a real browser with `just dev --mode staging` (default dev mode
  expects a local API and relay): nothing connects before **Start**,
  both viewers show a measured latency, raising one viewer's delay raises only
  its latency, pausing both drops upload to zero and resuming recovers, and
  **Stop** closes every connection. Then run `just ci`.
- File a GitHub issue asking the maintainer to try and promote `/lab`, and one
  on `moq-dev/moq` to link it from `README.md`.

## Waiting

- moq-dev/moq: the lab must be published to npm as an importable element that takes separate publish and watch URLs ([moq-dev/moq#14113](https://github.com/moq-dev/moq/issues/14113), planned in [web-latency-lab-and-compose](https://github.com/moq-dev/moq/blob/main/quest/0.24/web-latency-lab-and-compose.md)). Cleared once the published npm package lists the lab element in its `package.json` `exports` and the element accepts both URLs and a broadcast name.

## Closes

- [#384](https://github.com/moq-dev/moq.dev/issues/384)
