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

- Bump the `moq` submodule past the lab element, add its package and any new
  workspace dependencies to `package.json`, and regenerate `bun.lock`.
- Use a small `POST /v1/try/token` helper against `PUBLIC_API_URL` or a shared
  import from `moq-dev/demos`. Return the name, separate publish and watch URLs
  using their respective tokens, and the expiry as a `Date`. The publish token
  cannot subscribe. If live still uses the legacy API, select its `/try/token`
  route and numeric expiry at build time for live until the v1 migration lands.
  Verify both configured shapes before release.
- Add `src/pages/lab.mdx` and a client-only component like
  `src/components/carla.tsx` (`assets("/assets/")` and the publish and watch
  support elements):
  - Loading the page mints nothing and opens no connection. A **Start** button
    mints the broadcast and mounts the element with its publish URL, watch URL,
    and name.
  - **Stop**, leaving the page, or token expiry (one hour) removes
    the element and returns to **Start**. A refused mint shows its error.
- Link `/lab` from `src/pages/demo.mdx`, and add its OG card with existing
  art to `PAGES` in `src/pages/og/[kind]/[slug].png.ts`. Keep the copy factual,
  with no taglines or latency numbers.
- Verify in a real browser with `bun astro dev --mode staging` (`just dev` expects
  a local API and relay): nothing connects before **Start**,
  both viewers show a measured latency, raising one viewer's delay raises only
  its latency, pausing both drops upload to zero and resuming recovers, and
  **Stop** closes every connection. Then run `just ci`.
- File a GitHub issue asking the maintainer to try and promote `/lab`, and one
  on `moq-dev/moq` to link it from `README.md`.

## Waiting

- moq-dev/moq: the lab must land as an importable element that takes separate publish and watch URLs ([moq-dev/moq#14113](https://github.com/moq-dev/moq/issues/14113), planned in [web-latency-lab-and-compose](https://github.com/moq-dev/moq/blob/main/quest/0.24/web-latency-lab-and-compose.md)). Cleared once a package on `moq-dev/moq` `main` lists the lab element in its `package.json` `exports` and the element accepts both URLs and a broadcast name.

## Closes

- [#384](https://github.com/moq-dev/moq.dev/issues/384)

## Related

- [Point live links and API from moq.pro to kixel.ai](/quest/m2/live-kixel-ai.md) - switches the live API used to mint lab tokens
