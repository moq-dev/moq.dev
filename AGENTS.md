Read `VISION.md` for direction and repo boundaries, and `README.md` for setup, commands, and URL schemes.

# Rules

- **Deploys**: Merging to `main` deploys staging (`new.moq.dev`). Ask before merging into or pushing to `release` (`moq.dev`), or deploying or rolling back by hand (`just deploy*`, `just rollback*`, `wrangler deploy*`, `wrangler triggers deploy*`, `wrangler rollback*`, `wrangler versions deploy*`). Deploys upload a Worker version, smoke its preview, promote it to 100% traffic, then smoke the public hostname and automatically restore the prior version on failure.
- **Thin shell**: Never add protocol, player, demo, doc-mirror, benchmark-pipeline, or release-distribution code here. Fix `@moq/*` in `moq-dev/moq` and demos/`moq.pub`/`moq.watch` in `moq-dev/demos` first, then update consumed packages/embeds here (keep `@moq/*` and `demos` aligned).
- **Prune & rewrite**: Prefer clean rewrites and deleting dead code, compat shims, stale redirects, and unnecessary framework wrappers over incremental patchwork.
- **Copy & art**: Keep published blog posts frozen. Never invent marketing taglines or corporate copy; offer plain options when a heading must change. Hand-drawn art ships as SVG: `just trace` the PNG, compare visually, and commit only the SVG.

# Verification & Workflow

- **CI & PRs**: PRs squash-merge to `main`; release PRs merge-commit `main` into `release`. PRs run no CI—run `just ci` locally before pushing (Kixel Queue also runs it before landing to `main`). Dependabot PRs need no review once `just ci` passes on their head.
- **Runtime verification**: Use `NO_OPEN=1 just dev --port 0` for page checks; `just dev` does **not** serve Worker routes—verify Worker behavior (`/voice/token`, `Accept: text/markdown`, Go vanity, `X-Robots-Tag`, 404) with tests or `wrangler dev`.
- **Proofs**: Test simulations, routers, parsers, and URL builders with oracle or property/fuzz tests (like `src/components/huh/*.test.ts`), not just happy-path examples.
- **Quests**: Before any work, run `quest context` and follow it, unless already loaded. Change Quest skills upstream in `kixel-ai/quest`.
