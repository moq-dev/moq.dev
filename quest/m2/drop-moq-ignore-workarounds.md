# [XS] Remove temporary moq/ ignore workarounds after runner cleanup

## Goal

`biome.json`, `tsconfig.json`, and `bunfig.toml` no longer carry leftover
`"moq"` ignore entries from the submodule-removal transition in
[#437](https://github.com/moq-dev/moq.dev/pull/437), and `just ci` passes on
both local checkouts and persistent queue runners.

Non-goals: changing how `demos` or `worker/node_modules` are ignored, or
changing runner host configuration in this repository.

## Plan

Decided 2026-12-29 (maintainer): ✅ file the persistent-runner stale-submodule
cleanup upstream ([kixel-ai/dotfiles#2018](https://github.com/kixel-ai/dotfiles/issues/2018))
and track removing the temporary `"moq"` ignore workarounds once runner slots
clean deleted submodule directories between runs.

Context: [#437](https://github.com/moq-dev/moq.dev/pull/437) removed the `moq`
git submodule, but persistent queue runner slots kept an untracked `moq/` tree
across branch switches (run `52437001036`), forcing `"moq"` ignores to remain
in `biome.json`, `tsconfig.json`, and `bunfig.toml`.

Steps:

- Remove `"!moq"` from `files.includes` in `biome.json`.
- Remove `"moq"` and its transition comment from `exclude` in `tsconfig.json`.
- Remove `"moq/**"` and its transition comment from `pathIgnorePatterns` in
  `bunfig.toml`.
- Verify `just ci` passes cleanly locally and on the queue runner.

## Waiting

- kixel-ai/dotfiles:
  [kixel-ai/dotfiles#2018](https://github.com/kixel-ai/dotfiles/issues/2018)
  cleans stale removed git submodule directories on persistent queue runner
  slots (check once the issue closes and runner slots no longer retain an
  untracked `moq/` directory).

## Related

- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - companion post-`#437` cleanup
