See `VISION.md` for direction and `README.md` for setup or URL schemes.

# Rules

- **Deploys**: Merging to `main` deploys staging (`new.moq.dev`), except pushes that touch only `paths-ignore` in `.github/workflows/deploy.yml`. Ask before merging/pushing to `release` (`moq.dev`) or running manual deploys/rollbacks (`just deploy*`, `just rollback*`, `wrangler *deploy*`/`rollback*`).
- **Thin shell**: Never add protocol, player, demo, doc-mirror, benchmark-pipeline, or release-distribution code here; fix upstream in `moq-dev/moq` or `moq-dev/demos` and consume published packages or embeds.
- **Demos**: List every functional demo from [demo.moq.dev](https://demo.moq.dev/demos.json) on `/demo` (`src/pages/demo.mdx`), and remove the ones that retire.
- **Copy & art**: Keep published blog posts frozen. Never invent marketing taglines or corporate copy; offer plain options when a heading must change. Trace hand-drawn art to SVG with `just trace` (`tools/drawn/README.md`).

# Verification & Workflow

- **CI & PRs**: Run `just ci` before pushing (lint, types, tests, live build, Worker routes, Chromium smoke; `deploy.yml` and `just deploy` also page-check staging before upload). Release PRs merge-commit `main` into `release`. Dependabot PRs need no review once `just ci` passes on their head.
- **Dev server**: Use `NO_OPEN=1 just dev --port 0` for visual checks only; it does not serve Worker routes (`worker/README.md` covers local `/voice/token` via `wrangler dev`).
- **Proofs**: Prove parsers, routers, URL builders, and protocol simulations with independent oracle/property tests (`src/components/huh/*.test.ts`), and verify new CI/smoke gates fail on an injected fault.
- **Quests**: Before any work, run `quest context` and follow it unless already loaded.
