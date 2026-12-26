# [M] Update rind benchmark refresh tool and proof coverage for kixel-ai/rind 0.6

## Goal

`tools/rind/refresh.ts` runs cleanly against current `kixel-ai/rind` `main`
(`0.6.x`), preserves `kixel-ai/rind`'s three-tier proof status (`full` ✓,
`assumed` `?`, `partial` ◐) without mislabeling unaudited-foundation proofs as
end-to-end verified, accurately attributes `swole` measurements and current
hosts, and is guarded by unit tests so future `kixel-ai/rind` schema changes
fail loudly instead of corrupting benchmark cards.

Non-goals: rewriting `src/pages/blog/rind.mdx` narrative prose (covered by
[post-release-errata-and-huh-e2ee](/quest/m1/post-release-errata-and-huh-e2ee.md)),
building the `/benchmarks` page itself (owned by
[benchmarks-page-and-cards](/quest/m2/benchmarks-page-and-cards.md)), or
duplicating motion/mobile CSS polish on the `rind` charts (owned by open PR
[#394](https://github.com/moq-dev/moq.dev/pull/394)).

## Plan

Verified against `kixel-ai/rind` `origin/main` (`4741417b7c`, `rind 0.6.0`),
`tools/rind/refresh.ts` is broken on five independent fronts relative to
committed `src/components/rind/data/*.json` (`ccdda859`, 2026-11-09, `rind 0.3.3`):

1. **Deleted host files (`tools/rind/refresh.ts:22–27`)**: `HOSTS` hardcodes
   `desktop`, `nixos`, `nixos2`, and `kixtop`. `benchmarks/data/nixos2.json`
   and `benchmarks/data/kixtop.json` were deleted; current hosts in
   `kixel-ai/rind/benchmarks/data/` are `desktop` (Arrow Lake), `fedora`
   (Zen 5 Ryzen 9 9950X), `nixos` (Zen 3 Ryzen 9 5900XT), `mini` (Apple M5 Pro),
   `azure-x64` (Xeon 6973P-C), and `azure-arm` (Neoverse-V3).
2. **Removed `build_cost` key (`tools/rind/refresh.ts:35–36`)**: none of the six
   current `benchmarks/data/<host>.json` files contain `build_cost`
   (`docs/benchmarks.md#build-cost` reports no host has measured build cost yet),
   so `build(rind)` throws on `cost.status` instead of skipping gracefully or
   reading `admin/build-cost` output.
3. **Proof-status overclaim (`tools/rind/refresh.ts:202–204,226–233,251–263`)**: `libraries(rind)`
   reads `benchmarks/verified.toml` and labels every matching entry `"e2e"`
   (`proven end to end` ✓) without inspecting `v.status`. Since `kixel-ai/rind`'s
   Dec 2026 regrade (`kixel-ai/rind#1571`, `#2375`, `#2494`, `#2527`), 181 of
   186 `rind` entries (including AES-GCM, ChaCha20-Poly1305, X25519 on x86_64,
   and P-256) are `status = "assumed"` (`?`, unaudited foundations) and only 5
   are `status = "full"` (`✓`: `x25519-ecdh` on `aarch64`, `md5/*`, and
   `sha3-256/*`/`sha3-512/*`). Running `refresh.ts` today would falsely mark
   every `assumed` row as `proven end to end`.
4. **Measurement harness & DIT labels (`tools/rind/refresh.ts:70–71`,
   `src/components/rind/quic.tsx:35–36,155`, `src/components/rind/timings.tsx:58–60,107`)**:
   `kixel-ai/rind` replaced Criterion with `swole` (`swole_args` in host JSONs)
   and dropped the separate `"rind-dit-held"` library key (`Dit::hold()` is now
   the default in timed `rind` rows).
5. **Stale `moq-dev/rind` links (`tools/rind/refresh.ts:136`,
   `tools/rind/README.md:39`, `src/components/rind/chart.tsx:149`)**: still
   point at `github.com/moq-dev/rind` instead of `github.com/kixel-ai/rind`
   (`chart.tsx:149` formats the commit link shared by the build, coverage,
   QUIC, and timings cards).

Steps:

- **Consume upstream `admin/bench-report render --site` for sections, hosts,
  and proof grades alongside raw `ns` timings**:
  - `kixel-ai/rind`'s `admin/bench-report render --site` (`schema: 1`, prints
    JSON to stdout without writing files) already computes `sections`, the
    active `hosts` list, and per-host `grid` / `verified` proof statuses
    (`full` / `assumed` / `partial`) and citation `link`s across every library
    (`rind`, `aws-lc-rs`, `graviola`, `libcrux`), handling OS, arch, and CPU
    feature matching upstream. That eliminates both `runpy` scraping of Python
    `SECTIONS` and the stale hardcoded `HOSTS` / `PARTIAL` tables in
    `tools/rind/refresh.ts`.
  - Because `--site`'s `times` field emits formatted display strings and speed
    ratios (`[human(ns), bin, ratio]`) rather than raw nanoseconds, pair
    `admin/bench-report render --site` with raw numeric `ns` reads from
    `benchmarks/data/<host>.json` for `quic.tsx` and `timings.tsx`, failing
    loud with a clear schema error if upstream changes keys or adds an unknown
    proof status.
  - Fix `build(rind)` to fail loud (exit non-zero and leave
    `src/components/rind/data/build.json` untouched) when no host reports
    `build_cost` — or accept an explicit `admin/build-cost` JSON path — because
    `src/components/rind/build.tsx:26` reads `builds[0].tools` and crashes on
    an empty `hosts: []` array.
  - Update `tools/rind/refresh.ts:136`, `tools/rind/README.md:39`, and
    `src/components/rind/chart.tsx:149` (if not already updated by PR `#394`'s
    `motion-toggle-and-rind-polish` quest) to `https://github.com/kixel-ai/rind/...`,
    and document `swole` + the current six hosts in `tools/rind/README.md`.
- **Add `tools/rind/refresh.test.ts`** (included in `bun test`):
  - Test parsing against minimal committed fixtures representing `full` (`✓`),
    `assumed` (`?`), `partial` (`◐`), and `none` entries, missing `build_cost`,
    and `swole` host metadata.
  - Assert that `status = "assumed"` NEVER maps to `"e2e"` (`✓`), that an
    unknown proof status or missing required field fails loudly, and that
    `build()` exits non-zero without overwriting `build.json` when no host has
    `build_cost`.
- **Update chart attribution and data per the settled `## Waiting` choice**:
  - Replace hardcoded `"criterion's estimate"` in `src/components/rind/quic.tsx`
    and `src/components/rind/timings.tsx` with the dataset's recorded harness
    (`criterion` for Nov 9 historical data, `swole` for refreshed `0.6.x` data).
  - Apply the maintainer's choice below for whether `/benchmarks` reads a
    separate refreshed `src/components/bench/data/rind.json` (keeping
    `/blog/rind` at its Nov 9 launch snapshot) or refreshes
    `src/components/rind/data/libraries.json` in place with a distinct
    `assumed` (`?`) legend state in `src/components/rind/coverage.tsx`.
- Verify with `bun test` and `just ci`, and run `bun tools/rind/refresh.ts libraries <rind>`
  against a local `kixel-ai/rind` checkout (plus confirming `refresh.ts build <rind>`
  fails loud without modifying `build.json` when `build_cost` is absent).

## Waiting

- Maintainer: `quest/m2/benchmarks-page-and-cards.md` plans to embed
  `src/components/rind/quic.tsx` (`libraries.json`) on the live `/benchmarks`
  page, while `src/components/rind/data/libraries.json` is currently pinned to
  the Nov 9, 2026 `rind 0.3.3` launch snapshot (Criterion, 4 old hosts, and
  pre-regrade `✓` proof grades that `kixel-ai/rind` has since regraded to `?`
  unaudited foundations). How should refreshed `0.6.x` `kixel-ai/rind` data be
  stored?
  - Keep `/blog/rind` frozen at Nov 9 and emit a separate current `src/components/bench/data/rind.json` for `/benchmarks` (Recommended) - preserves `/blog/rind` as a historical launch snapshot (paired with an erratum in `/quest/m1/post-release-errata-and-huh-e2ee.md`) while `/benchmarks` shows current `0.6.x` `swole` numbers and accurate `✓`/`?`/`◐` proof grades
  - Refresh `src/components/rind/data/libraries.json` in place and add `?` (`assumed`) to `coverage.tsx` - keeps one single `rind` dataset across `/blog/rind` and `/benchmarks`, at the cost of mutating `/blog/rind`'s launch-day charts to post-regrade `0.6.x` data

## Related

- [Add data-backed congestion control and transport benchmark cards](/quest/m2/benchmarks-page-and-cards.md) - embeds the `rind` QUIC packet-seal card on `/benchmarks`
- [Decide /huh E2EE toggle and add errata notes to /blog/rind and /blog/update-022](/quest/m1/post-release-errata-and-huh-e2ee.md) - adds the dated proof-regrade and `0.6` note to `/blog/rind`
- [Audit the docs](/quest/m2/audit-docs.md) - broader repository-wide doc audit
