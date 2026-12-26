# [M] Audit dependencies

## Goal

Direct dependencies across all ecosystems (package manifests, flake inputs, toolchains, CI actions, the `moq` submodule, forks, and pins) are current, healthy, and worth their weight.

## Plan

- New releases since the last baseline (or the past year on a first run): major/minor at or above 1.0, minor/patch below 1.0, skipping commit-hash pins like nixpkgs. Read release notes for useful features, used deprecations, and removable workarounds (search code comments and issue links).
- Upstream health: archived or unmaintained upstreams; research alternatives only for flagged ones.
- Fork drift: diff commits both ways against upstream, port worthwhile fixes, and drop obsolete patches.
- Held-back majors: what blocks each and its cost.
- Dead weight: unused dependencies or ones replaceable by the platform or an existing dependency.
  The code audit in [#360](https://github.com/moq-dev/moq.dev/pull/360) ran `knip` and left its dependency
  findings here: `@microsoft/api-extractor` is declared only in the root `package.json`, and nothing here or in the
  pinned submodule uses it; `rolldown` is imported only by `moq/js/common/vite-plugin-worklet.ts`, which
  `astro.config.ts` and both `sites/*/vite.config.ts` load, so it stays; and `src/lib/markdown.ts` imports types
  from `mdast`, which `package.json` does not declare. (`@moq/json` was since restored in
  `src/components/voice-demo.tsx` by [#348](https://github.com/moq-dev/moq.dev/pull/348).)
- Land trivial bumps in the PR; non-trivial upgrades, feature adoptions, workaround removals, and replacements are follow-up quests. Record the cutoff date as the baseline in the PR.

## Role

- advice
