# [M] Audit the code

## Goal

All repository code (scripts, recipes, flags, config keys, and routes; excluding dependencies, the `moq` submodule, and generated output) earns its complexity.

## Plan

- Dead code: unused exports, flags, config keys, routes, and recipes (trace reads in code, not docs; give dead-code tools every real entry point).
- Overbuilt code: duplicate logic (search by body, not name), single-use abstractions, layers that don't earn their cost, and needless branching, starting with the largest modules.
- Lint suppressions: drop one at a time and re-lint to confirm each is still needed and says why.
- Comments: keep non-obvious whys and external constraints; treat workaround or confusing-code comments as refactor signals, and encode `keep in sync` style comments in types, lints, or tests.
- Deprecations: calls to APIs deprecated on the oldest supported toolchain or runtime.
- Verify findings before acting (some duplicates are deliberate). Delete dead private code and land simplifications in the PR; route, feature, or public-surface changes become follow-up quests. List intentionally kept items in the PR.

## Role

- advice
