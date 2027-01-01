# [XS] Scope Tailwind v4 CSS scanning to src/

## Goal

`src/layouts/global.css` scans only site sources (`src/`) for Tailwind classes,
so edits to `quest/`, docs, or `tools/` (ignored by `.github/workflows/deploy.yml`)
never emit CSS rules or change the built stylesheet hash, and an invariant test
mechanically enforces explicit Tailwind source scoping.

Non-goals: changing visual styles or Tailwind tokens, or refactoring CSS inside
`@moq/demo-*` (which already render standalone Shadow DOM stylesheets without
Tailwind).

## Plan

Decided 2027-01-01 (maintainer, backlog audit `/quest-plan`, [#513](https://github.com/moq-dev/moq.dev/issues/513)):
✅ scope Tailwind v4 scanning in `src/layouts/global.css` to `source("../")`
and prove it with an invariant test in `src/lib/invariants.test.ts` (rejected:
leaving bare `@import "tailwindcss";` scanning `quest/`, docs, and `tools/`).

Steps:

1. In `src/layouts/global.css`, change `@import "tailwindcss";` to
   `@import "tailwindcss" source("../");` (relative to `src/layouts/`, pointing
   at `src/`). Confirm no mounted `@moq/demo-*` package relies on site Tailwind
   classes (all use standalone Shadow DOM CSS).
2. Diff the built CSS (`dist/_astro/*.css`) before and after the change and
   verify that only unused classes sourced from outside `src/` (quests, docs,
   tools, scripts) disappear, with zero classes used by built HTML removed.
3. Verify the repro from `#513` fails to leak: appending `mt-[123.456px]` to a
   file outside `src/` (e.g., `quest/README.md`) and rebuilding emits zero
   occurrences of `123.456px` in `dist/_astro/*.css` (revert the temporary
   repro edit before committing).
4. Add a helper + test (including a negative-injection test) in
   `src/lib/invariants.test.ts` asserting `src/layouts/global.css` declares an
   explicit Tailwind `source(...)` restricted to `src/` (never bare
   `@import "tailwindcss";`).
5. Run `just ci` cleanly (including Chromium smoke across all desktop and
   mobile viewports).

## Closes

- [#513](https://github.com/moq-dev/moq.dev/issues/513)
