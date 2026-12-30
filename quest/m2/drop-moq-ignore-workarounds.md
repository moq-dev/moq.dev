# [XS] Remove temporary moq/ ignore workarounds after runner cleanup

## Goal

`biome.json`, `tsconfig.json`, and `bunfig.toml` no longer carry leftover
`"moq"` ignore entries from the submodule-removal transition in
[#437](https://github.com/moq-dev/moq.dev/pull/437), and `just ci` passes on
both clean checkouts and persistent queue runners.

Non-goals: changing how `demos` or `worker/node_modules` are ignored, or
changing runner host configuration in this repository.

## Plan

Decided 2026-12-29 (maintainer): ✅ track removing the temporary `"moq"` ignore
workarounds once persistent queue runner slots no longer retain stale removed
submodule directories.

Context: [#437](https://github.com/moq-dev/moq.dev/pull/437) removed the `moq`
git submodule, but persistent queue runner slots kept an untracked `moq/` tree
across branch switches (run `52437001036`), forcing `"moq"` ignores to remain
in `biome.json`, `tsconfig.json`, and `bunfig.toml`. Since then:

- [kixel-ai/dotfiles#2018](https://github.com/kixel-ai/dotfiles/issues/2018)
  closed after confirming both `mq-arm64*` slots are clean and
  `actions/checkout@v7` (`queue-build.yml`) cleans leftover untracked dirs on
  subsequent jobs.
- [kixel-ai/quest#2946](https://github.com/kixel-ai/quest/pull/2946) (closing
  [kixel-ai/quest#2938](https://github.com/kixel-ai/quest/issues/2938)) fixed
  checkout-layer retired-gitlink cleanup in `queue-run` as well.

Note: older local clones or T3 worktrees branched from a base checkout that
still holds an untracked `moq/` directory on disk must delete that stale `moq/`
folder before running `just ci`.

Steps:

- Remove `"!moq"` from `files.includes` in `biome.json`.
- Remove `"moq"` and its transition comment from `exclude` in `tsconfig.json`.
- Remove `"moq/**"` and its transition comment from `pathIgnorePatterns` in
  `bunfig.toml`.
- Verify `just ci` passes cleanly in a checkout without a stale `moq/` directory
  and confirm the queue runner passes on landing.

## Related

- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - companion post-`#437` cleanup
- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - removes `demos` ignores when the `demos` submodule drops
