# [S] Harden /watch embed URLs and guard @moq/* npm packaging

## Goal

`watchEmbed()` fails closed on dot-segments and empty path segments and omits
empty query parameters, the unused direct `@moq/libav` devDependency is removed
so it cannot split-version against `@moq/watch` and `@moq/publish`,
`src/lib/package-versions.test.ts` guards every `@moq/*` package in `bun.lock`,
and OG card tests cover `mesh: true`.

Non-goals: removing `PUBLIC_API_URL` (kept for
[/quest/m2/browser-latency-lab.md](/quest/m2/browser-latency-lab.md)),
removing `tools/rind/` and `pkgs.python3` (tracked separately in
[/quest/m1/prune-legacy-tools-and-redirects.md](/quest/m1/prune-legacy-tools-and-redirects.md)),
replacing `src/lib/media.ts` (deleted in
[/quest/m2/bump-demos-submodule.md](/quest/m2/bump-demos-submodule.md) in favor
of `@moq-demos/ui/vite-plugin-moq-assets`), removing the temporary `moq` ignores
(tracked in
[/quest/m2/drop-moq-ignore-workarounds.md](/quest/m2/drop-moq-ignore-workarounds.md)),
or changing `tools/cards/` (tracked in
[/quest/m1/takumi-announcement-cards.md](/quest/m1/takumi-announcement-cards.md)).

## Plan

Decided 2026-12-29 (agent, per maintainer long-term direction): ✅ keep
`PUBLIC_API_URL` and focus this quest strictly on changes that prevent real
bugs or compound long-term (`watchEmbed()` soundness, single-version `@moq/*`
lock coverage + removing stale direct `@moq/libav` pin, and `mesh: true` OG
test). Removing `tools/rind/` + `pkgs.python3` and unifying `tools/cards/` are
split into dedicated `m1` pruning quests.

Steps:

- **Harden `watchEmbed()` (`src/lib/embed.ts` & `src/lib/embed.test.ts`)**:
  - Split `name` on `/` and reject any `project` or `name` segment that is
    empty (`""`), `"."`, or `".."` (returning `undefined` so `Watch` shows its
    fallback alert instead of resolving `/bbb.hang`, `/`, or `/demo//`).
  - Change query forwarding from `if (value !== null)` to `if (value)` so
    empty `?jwt=`, `?relay=`, or `?cloudflare=` values are not forwarded into
    `moq.watch` (where `params.has("jwt")` suppresses `try` watch-token
    minting).
  - Add unit tests in `src/lib/embed.test.ts` covering `.` / `..` / leading or
    repeated slashes in `project` and `name`, and empty `?jwt=` / `?relay=` /
    `?cloudflare=`.
- **Remove stale direct `@moq/libav` devDependency**:
  - Delete `"@moq/libav": "^0.22.0"` from `package.json` `devDependencies`
    (zero direct imports since `#437`; keeping a separate root pin risks
    splitting `@moq/libav` once `@moq/watch` / `@moq/publish` bump it) and
    regenerate `bun.lock`.
- **Guard all `@moq/*` resolutions (`src/lib/package-versions.test.ts`)**:
  - Discover every unique `@moq/*` package name resolved in `bun.lock` (not
    just `watch`, `publish`, and `signals`) and assert each resolves to a
    single version across the site and `demos` workspaces.
- **Clean up minor `#435` OG card nits**:
  - Update the stale `og:image:width/height` comment in
    `src/layouts/global.astro` (all site OG cards are now generated at
    1200×675).
  - Add a test in `scripts/check-og.test.ts` rendering `{ title: "...", mesh: true }`
    and checking exact 1200×675 dimensions so missing mesh icons fail in
    `bun test` as well as `astro build`.
- Verify:
  - Run `just ci` (`biome`, `tsc`, `quest check`, `bun test`, live build,
    `check-og.ts`, `check-pages.ts`, Bun pin check).
  - Spot-check `/watch?project=.&name=bbb.hang` and
    `/watch?project=demo&name=..` in `just dev` (confirm fallback alert, no
    iframe loaded).

## Related

- [/quest/m0/ci-worker-and-process-hygiene.md](/quest/m0/ci-worker-and-process-hygiene.md) - companion CI/Worker hardening
- [/quest/m2/bump-demos-submodule.md](/quest/m2/bump-demos-submodule.md) - deletes `src/lib/media.ts` in favor of `@moq-demos/ui/vite-plugin-moq-assets`
