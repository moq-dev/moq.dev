# [S] Verify doc links, web-component snippets, and recipes in CI

## Goal

`just ci` automatically catches broken or redirect-only `doc.moq.dev` links,
deleted `moq-dev/moq` source paths, stale `<moq-*>` element attributes, invalid
`cargo` / `nix` package names, unsupported `?cloudflare=` draft labels, retired
non-blog claims/tokens, and stale `./moq`-derived benchmark fixtures across
non-blog pages (`src/pages/`, `sites/`, and `README.md`), using only the pinned
`./moq` submodule with zero network calls.

Non-goals: rewriting historical blog posts under `src/pages/blog/`, running
live network link checks in CI, scraping Rust `moq-cli` or `moq-gst` source
files from TypeScript (upstream already validates CLI docs against its compiled
clap spec in `rs/moq-cli/src/docs_test.rs`; full flag checks belong on an
upstream compiled-spec export if ever needed), or adding a temporary `tsc`
snippet harness while no non-blog page contains fenced TypeScript blocks.

## Plan

Because `moq-dev/moq` is already checked out in-tree as the `./moq` submodule,
`moq.dev` can validate its non-blog docs, recipes, and demos directly against
upstream sources and manifests instead of maintaining hand-written link
denylists that miss new renames and removals.

Steps:

- Add `scripts/check-docs.ts` (and unit tests `scripts/check-docs.test.ts` run
  by `bun test`) wired into `just ci` alongside `scripts/check-pages.ts`:
  1. **Submodule-backed `doc.moq.dev` & `github.com/moq-dev/moq` link check**:
     - Scan all non-blog pages (`src/pages/*.{astro,mdx}`, `sites/**`,
       `README.md`, and built `dist/**/index.html` outside `/blog/`).
     - Resolve every `https://doc.moq.dev/<path>` directly against `./moq/doc/`
       and reject any path that either does not exist or is a legacy redirect
       entry in `./moq/doc/worker.ts` (`MOVED` / `FLATTENED`, whose `.md`
       agent fetches would otherwise redirect or 404). This supersedes any
       static prefix denylist in `scripts/check-pages.ts`.
     - Resolve every `https://github.com/moq-dev/moq/(blob|tree)/main/<rel>`
       URL directly against `./moq/<rel>` (catching deleted directories such as
       `js/moq-boy`, `rs/moq-rtc`, `rs/moq-flate`, `rs/moq-native`).
  2. **Web-component attribute & structure check**:
     - Extract static `<moq-watch>`, `<moq-publish>`, `<moq-boy>`, and
       `<moq-carla>` embed snippets from rendered code containers in built
       `dist/**/index.html` outside `/blog/` (`<pre>`, `<code>`, and the
       syntax-highlighted hero code pill's rendered text, so `src/pages/index.astro`'s
       `<span>`-split hero snippet is verified while plain card prose like
       `index.astro:46` is not false-positived) plus fenced `html` blocks in
       non-blog `.mdx` files and `README.md`.
     - Validate every attribute name against the `OBSERVED` / `OBSERVED_LATER`
       attribute tuples parsed from `./moq/js/watch/src/element.ts`,
       `./moq/js/publish/src/element.ts`, `./moq/demo/boy/src/element.ts`, and
       `./moq/demo/carla/web/src/element.ts`, **explicitly excluding
       `invisible`** (which `js/publish/src/element.ts:52` keeps in `OBSERVED`
       solely to throw on it until after 0.22). Require `url`, `name`, and a
       `<canvas>` / `<video>` child on static embed snippets.
  3. **Manifest-backed recipe, draft-label, and retired-token check**:
     - Scan fenced `bash`/`sh` blocks and `?cloudflare=<label>` examples across
       non-blog pages, `sites/watch/src/main.ts`, and `README.md`:
       - Verify `cargo install <crate>` names a published crate in
         `./moq/Cargo.toml` (rejecting `publish = false` crates like `moq-boy`
         or deleted crates like `hang-cli`).
       - Verify `nix shell` / `nix run github:moq-dev/moq...#<pkg>` names a
         package output declared in `./moq/flake.nix`.
       - Verify `?cloudflare=draft-<N>` examples only cite `moq-transport`
         drafts present in `./moq/rs/moq-net/src/version.rs` (`ALPNS`),
         catching dropped drafts such as `draft-14` and `draft-16`.
       - Reject retired upstream features, hosts, and removed flags
         (`moq-e2ee`, `cdn.moq.pro`, `--client-connect`, in-browser `Whisper`
         captions) across non-blog pages.
  4. **Upstream fixture freshness**:
     - Keep `src/components/huh/demand.test.ts` validating `CATALOG` against
       `@moq/hang/catalog` `RootSchema.parse`, and check that any committed
       `./moq`-derived benchmark JSON (such as `cc-sim.json` once
       [benchmarks-page-and-cards](/quest/m2/benchmarks-page-and-cards.md)
       lands) records the current pinned `./moq` submodule commit so submodule
       bumps cannot leave stale tables behind.
- Wire `bun scripts/check-docs.ts` into `justfile`'s `ci` target.
- Verify with negative unit tests in `scripts/check-docs.test.ts` (each
  injected drift — including `<moq-publish invisible>`, a broken `<span>`-split
  hero pill, and a plain prose `<moq-watch>` non-false-positive — behaves as
  expected with an exact `file:line` diagnostic) and run `just ci`.

## Required

- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - advances `./moq` to 0.22 so `./moq/doc/`, `./moq/js/`, `./moq/rs/moq-net`, `./moq/Cargo.toml`, and `./moq/flake.nix` match live 0.22 docs and APIs
- [Fix broken hero snippet, 404 doc links, and stale feature claims](/quest/m1/fix-broken-links-and-claims.md) - clears existing 404 doc links and broken hero markup before the guard turns on
- [Update /demo, /watch, and /publish recipes to 0.22](/quest/m1/update-demo-and-embed-recipes.md) - clears existing `/demo`, `README.md`, and `sites/watch` recipe drift before the guard turns on
- [Retire stale orphan /source and /issues pages](/quest/m1/retire-orphan-source-and-issues.md) - removes unlinked legacy pages that cite deleted crates and APIs
- [Fix deleted moq-e2ee, Whisper, HLS, and /demo live-export drift](/quest/m1/fix-e2ee-and-live-accuracy-drift.md) - clears the remaining non-blog `moq-e2ee` (including `/huh` prose), Whisper, and `export fmp4` drift before the guard turns on

## Related

- [Add data-backed congestion control and transport benchmark cards](/quest/m2/benchmarks-page-and-cards.md) - adds `cc-sim.json` whose freshness against `./moq/bench/cc-sim/README.md` this harness guards
- [Embed click-to-play moq-watch preview with live latency control and quick-start tabs](/quest/m2/inline-hero-player.md) - adds homepage quick-start code snippets verified by this harness
- [Audit the docs](/quest/m2/audit-docs.md) - broader repository-wide doc audit
