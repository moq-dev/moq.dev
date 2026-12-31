# [S] Tighten browser smoke gate, Worker asset MIME checks, and just ci parallelism

## Goal

`just smoke` runs only the live build and Chromium smoke gate as documented, `just ci` stops serializing live and staging builds end-to-end inside `_pages`, and `scripts/smoke.ts` enforces zero transport connections and strict paused-motion invariants without dead checks or self-testing MIME stubs:

- `just smoke` builds `live` (`dist/`) and runs `just _smoke` directly instead of aliasing `_pages` (which currently forces a staging build, Worker install, and two Wrangler `unstable_dev` boots before Chromium launches).
- `just ci` runs the live build + `check-pages live` + `_smoke` in parallel with the staging build + `check-pages staging` (then runs `install-worker`, Wrangler dry-run, and `worker/check-dist.mjs` once both builds finish), cutting CI wall-clock time without weakening any check.
- `scripts/smoke.ts` enforces:
  - Zero `WebSocket`, `WebSocketStream`, `WebTransport`, or relay requests on **every** non-player, non-voice page (`/`, `/demo`, `/huh`, `/robotics`, `/ai`, `/blog`, `/blog/rind`)—not only `/` and `/huh`.
  - Strict `paused.frames === 0` on `/huh` immediately (it mounts static SVG `src/components/huh/cat.astro`, not `<moq-cat>`), keeping the temporary `paused.frames <= 1` exemption scoped strictly to `<moq-cat>` pages until [moq-dev/demos#126](https://github.com/moq-dev/demos/issues/126) lands.
  - No dead `astro-island[client="only"][ssr]` waits (zero `client:only` islands remain after `#467` and `#481`).
  - No redundant 8× `Bun.serve` self-MIME `/assets/` fetch loop.
- `worker/check-dist.mjs` verifies every built `/assets/*.{js,mjs,wasm}` file returns HTTP `200` with the expected `text/javascript` or `application/wasm` `Content-Type` through Wrangler's actual Cloudflare asset router once per environment (`live` and `staging`).

Non-goals: removing `<moq-cat>`'s `paused.frames <= 1` exemption or the `window.addEventListener("unload", ...)` suppression before their upstream fixes ship (tracked in [/quest/m2/drop-smoke-workarounds.md](/quest/m2/drop-smoke-workarounds.md)), altering `.github/workflows/deploy.yml`, or changing Nix `.#browser` Playwright pinning.

## Plan

Decided 2026-12-30 (audit `/quest-plan`): ✅ split `just smoke` from `_pages`, parallelize live/staging CI work, close the `scripts/smoke.ts` gaps, and move `/assets/` MIME verification into `worker/check-dist.mjs` where Cloudflare's real asset router serves the files (rejected: leaving `just smoke` aliased to `_pages`; keeping the 8× `Bun.serve` self-MIME loop in `scripts/smoke.ts`).

Steps:

1. **Decouple `just smoke` and parallelize `_pages` in `justfile`**:
   - Change `smoke` from `smoke: _pages` to `smoke: install (build "live") _smoke` (matching `README.md` and the `justfile` comment).
   - Refactor `just ci` / `_pages` so `build live` + `check-pages live` + `_smoke` run concurrently with `build staging` + `check-pages staging`, and run `install-worker` + Wrangler dry-run + `worker/check-dist.mjs` once both build outputs exist (preserving clean process-group cancellation on `INT`/`TERM` and exiting non-zero if any sub-stage fails).
   - Update `README.md` if any `just ci` / `just smoke` timing or recipe wording changes.
2. **Tighten `scripts/smoke.ts`**:
   - Define an explicit `NO_TRANSPORT_PAGES` set covering `/`, `/demo`, `/huh`, `/robotics`, `/ai`, `/blog`, and `/blog/rind` (excluding dedicated players `/boy`, `/carla`, `/watch?...`, `/publish` and status-polling `<moq-voice>` pages `/voice` and `/blog/webrtc-is-still-the-problem`) and assert zero `webSockets`, `webSocketStreams`, `webTransports`, and `relayRequests` on all of them.
   - Change the paused-motion assertion so `/huh` requires `paused.frames === 0` (`const maxFrames = demo === "moq-cat" ? 1 : 0`) while keeping the comment referencing [moq-dev/demos#126](https://github.com/moq-dev/demos/issues/126).
   - Delete both dead `page.waitForFunction(() => !document.querySelector('astro-island[client="only"][ssr]'))` waits.
   - Delete the `if (demo && demo !== "moq-cat")` `/assets/` fetch loop against `Bun.serve`.
3. **Move real `/assets/` MIME verification into `worker/check-dist.mjs`**:
   - In `worker/check-dist.mjs`, scan `assets/*.{js,mjs,wasm}` inside `dir`, assert at least one `.js` and one `.wasm` asset exist, fetch each through the running Wrangler `unstable_dev` server, and assert HTTP `200`, expected `Content-Type` (`application/wasm` for `.wasm`, `text/javascript` for `.js`/`.mjs`), and `X-Robots-Tag` parity.
4. **Verify**:
   - Run `just smoke` standalone and confirm it builds only `dist/` and runs Chromium smoke without starting Wrangler or building `.tmp/dist-staging`.
   - Run `just ci` cleanly and confirm all stages pass, including the expanded `worker/check-dist.mjs` `/assets/` checks.

## Related

- [/quest/m2/drop-smoke-workarounds.md](/quest/m2/drop-smoke-workarounds.md) - removes the remaining `<moq-cat>` rAF exemption and `unload` listener shim once upstream fixes ship
