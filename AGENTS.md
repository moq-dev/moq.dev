Read `README.md` for `moq.dev`, setup, and the broadcast URL scheme (`moq.pub`, `moq.watch`, and the interactive demos live in `moq-dev/demos`).

# Rules

- Merging to main deploys staging. Ask before merging into or pushing to `release`, or deploying by hand (`just deploy*`, `wrangler deploy`).
- Keep this repo a thin shell over `moq.dev` (blog and thin demo mounts): protocol, players, publishers, and new interactive labs belong upstream in `moq-dev/moq` (`@moq/*`), interactive demos and `moq.pub`/`moq.watch` belong in `moq-dev/demos` (mounted via the `demos` submodule), reference docs in `doc.moq.dev`, benchmarks upstream (`moq-dev/bench` / `bench.moq.dev` and `moq-dev/moq`'s `bench/`), and package/release-distribution Workers in a dedicated infra repo. Do not add new synthetic network simulators, mirrored API docs, duplicate benchmark pipelines, or release-distribution Workers here (existing `/huh` diagrams and `worker/vanity.ts` stay here); fix `@moq/*` or demo issues upstream first, then update the published `@moq/*` packages together with the `demos` submodule here.

# Development

PRs target `main` and land as squash merges. Release PRs from `main` into `release` land as merge commits.
No CI runs on pull requests: run `just ci` locally before pushing (Kixel Queue also runs it before landing to `main`).
Nobody pushes a Dependabot PR, so whoever merges one runs `just ci` on its head first; it needs no review once it passes.
Verify in the dev server (`just dev`).
Hand-drawn art ships as SVG: `just trace` the drawn PNG, compare the two, then commit only the SVG.
A redesign keeps the live site's copy: never write new taglines or marketing lines, and offer plain options when a heading must change.

Quests: before any work, run `quest context` and follow it, unless this session already holds its rules.
Change Quest skills upstream in kixel-ai/quest.
