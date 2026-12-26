# [S] Decide /huh E2EE toggle and add errata notes to /blog/rind and /blog/update-022

## Goal

Settle the two content decisions affecting `/huh` Section 4's interactive E2EE
toggle and the two active reference blog posts (`/blog/rind` and
`/blog/update-022`), so visitors and coding agents are not misled by removed
bindings (`Dart`), deleted drafts (`moq-e2ee`) in `#ai-changelog`, outdated
`rind = "0.3"` Cargo snippets, or pre-regrade AES-GCM proof claims.

Non-goals: removing the undisputed `moq-e2ee` draft claim from live
`src/pages/huh.astro` and `src/components/huh/demand.ts` (already owned by
[fix-e2ee-and-live-accuracy-drift](/quest/m1/fix-e2ee-and-live-accuracy-drift.md)),
rewriting older 2022–2026 historical blog prose (covered by the global
historical-post provenance note in
[agent-markdown-and-llms-full](/quest/m1/agent-markdown-and-llms-full.md)),
rebuilding `tools/rind/refresh.ts` (owned by
[update-rind-refresh-and-proof-status](/quest/m1/update-rind-refresh-and-proof-status.md)),
or writing new marketing taglines (`AGENTS.md`).

## Plan

Verified against `moq-dev/moq` `main` (`c0bb2597b7`) and `kixel-ai/rind`
`origin/main` (`4741417b7c`):

- **`/huh` Section 4 interactive E2EE toggle** (`src/pages/huh.astro:187–191`,
  `src/components/huh/tracks.tsx:23,69–81,135–137`,
  `src/components/huh/demand.ts:32–43`,
  `src/components/huh/demand.test.ts:35–40`):
  - [fix-e2ee-and-live-accuracy-drift](/quest/m1/fix-e2ee-and-live-accuracy-drift.md)
    removes the undisputed `moq-e2ee` project-draft claim immediately.
  - Apply the settled `## Waiting` choice below: either keep the interactive
    toggle framed strictly around generic application-layer payload encryption
    and opaque track naming (no code deletion beyond the prose fix), or remove
    the toggle, the `opaque()` helper and its test, and the E2EE paragraph
    completely.
- **Active reference posts (`/blog/rind` and `/blog/update-022`) and broken 2026
  `tree/main` links**:
  - `src/pages/blog/rind.mdx` (still linked from `kixel-ai/rind`'s `README.md`
    as the launch post):
    - Lines 40 and 152 link `github.com/moq-dev/rind` instead of
      `github.com/kixel-ai/rind` (tracked in stale draft PR
      [#238](https://github.com/moq-dev/moq.dev/pull/238)).
    - Line 74 says `rind` lacks other architectures for lack of test hardware,
      whereas `kixel-ai/rind/docs/platforms.md` now ships assembly for `x86_64`,
      `aarch64`, and `armv7` plus a portable Rust backend tested on `x86`,
      `ARMv5TE`, `s390x`, and `riscv64gc`.
    - Lines 110 and 114–115 claim AES-GCM is formally verified (`✓`), whereas
      `kixel-ai/rind`'s Dec 2026 regrade (`kixel-ai/rind#1571`, `#2375`,
      `#2494`, `#2527`) moved AES-GCM (and 181 of 186 `rind` entries in
      `benchmarks/verified.toml`) to `status = "assumed"` (`?`, unaudited
      foundations) pending foundation review.
    - Line 164 pins `rind = "0.3"` in the copy-paste `Cargo.toml` block;
      current `kixel-ai/rind` is `0.6.0` (with breaking minor releases).
  - `src/pages/blog/update-022.mdx` (lines 215–217 explicitly tell coding
    agents to read `#ai-changelog`):
    - Lines 277 and 471–474 list `moq-e2ee` / `draft-lcurley-moq-e2ee-01`
      (deleted in `moq-dev/moq#13615`).
    - Lines 476, 480, and 530 list `Dart` bindings, codecs, and simulator
      artifacts (deleted in `moq-dev/moq#11332`).
  - Four recent 2026 posts link deleted `main` paths in `moq-dev/moq` (404s):
    `src/pages/blog/moq-boy.mdx:174` (`js/moq-boy`),
    `src/pages/blog/open-for-business.mdx:173` (`rs/moq-rtc`),
    `src/pages/blog/on-a-boat.mdx:149` (`rs/moq-native/Cargo.toml`), and
    `src/pages/blog/update-00.mdx:134` (`rs/moq-flate` and `js/flate`).
  - Once the `## Waiting` choice is settled, apply the chosen errata/updates
    (using `updated:` frontmatter in `src/layouts/global.astro` so JSON-LD and
    the sitemap reflect the revision), close superseded draft PR `#238` if
    `rind.mdx` links are updated here, and verify with `just ci`.

## Waiting

- Maintainer: `moq-e2ee` was deleted in `moq-dev/moq#13615`. Once
  `fix-e2ee-and-live-accuracy-drift` drops the `moq-e2ee` draft name from
  `src/pages/huh.astro:187–191`, should `/huh` Section 4 keep or remove the
  interactive E2EE toggle (`src/components/huh/tracks.tsx`)?
  - Keep the toggle framed as application-layer encryption (Recommended) - retains the interactive demonstration that relays route opaque names and ciphertext without claiming an upstream `moq-e2ee` package
  - Remove the toggle and E2EE prose - delete the `End-to-end encryption` button, `opaque()` helper, its test (`src/components/huh/demand.test.ts:35–40`), and the E2EE paragraph so `/huh` only shows what `moq-dev/moq` ships directly
- Maintainer: `/blog/rind` (linked from `kixel-ai/rind`'s README) and
  `/blog/update-022` (explicitly referenced by `#ai-changelog` for coding
  agents) contain active technical drift (`rind = "0.3"` vs `0.6.0`, `moq-dev/rind`
  links, pre-regrade AES-GCM `✓` claim vs `?` unaudited foundations, deleted
  `moq-e2ee` and `Dart`), and four 2026 posts have dead `github.com/moq-dev/moq/tree/main/...`
  links. Should we update them?
  - Add short dated errata notes and fix active snippets/links (Recommended) - add `updated:` frontmatter and brief factual notes to `/blog/rind` and `/blog/update-022`, bump `rind = "0.6"` + `kixel-ai/rind` links, and fix or note the four 404 `tree/main` links while leaving original narrative prose intact
  - Leave all published blog posts untouched - rely solely on the global historical-post provenance banner from `/quest/m1/agent-markdown-and-llms-full.md` and leave `/blog/rind` and `/blog/update-022` frozen at publication

## Related

- [Fix deleted moq-e2ee, Whisper, HLS, and /demo live-export drift](/quest/m1/fix-e2ee-and-live-accuracy-drift.md) - removes the live homepage and `/huh` `moq-e2ee` draft claims without waiting on the toggle or blog-errata decisions
- [Update rind benchmark refresh tool and proof coverage for kixel-ai/rind 0.6](/quest/m1/update-rind-refresh-and-proof-status.md) - repairs `tools/rind/refresh.ts` and updates proof/benchmark data for `kixel-ai/rind`
- [Add HTTP Link discovery, agent-skills index, /llms-full.txt, and clean .md output](/quest/m1/agent-markdown-and-llms-full.md) - adds the global dated provenance line on historical blog posts
