# [S] Remove deploy-only wrangler from root devDependencies

## Goal

Root `bun install` (every agent worktree and every merge-queue `just ci` run) no longer installs the ~257 MB `wrangler` dependency tree (`@cloudflare/workerd`, `cloudflare`, `miniflare` + `sharp@0.35.5`, `@esbuild`, and `wrangler` — 31% of the 829 MB `node_modules`), while `just deploy-upload`, `.github/workflows/deploy.yml`, and local `/voice` Worker development (`wrangler dev`) continue working with a locked, Dependabot-tracked `wrangler` version.

Non-goals: changing Worker runtime behavior in `worker/index.ts`, removing `wrangler.jsonc`, or replacing `wrangler` with a different Cloudflare deploy tool.

## Plan

Decided (agent, internal tooling): isolate `wrangler` in a standalone non-workspace manifest at `worker/package.json` + `worker/bun.lock` (tracked by Dependabot with the repo's 7-day cooldown) and install it on demand in `just deploy-upload` and local `/voice` dev (rejected: running unpinned/lockfile-less `bunx wrangler@<ver>`, which drops lockfile integrity and Dependabot tracking; pulling `wrangler` from nixpkgs, which reintroduces Nix into `.github/workflows/deploy.yml` against `/quest/m2/drop-moq-submodule.md`).

Steps:

- Remove `"wrangler"` from root `package.json` `devDependencies` and regenerate root `bun.lock` (`bun install`). (`worker/index.ts`, `worker/vanity.ts`, and `worker/index.test.ts` already have zero imports from `wrangler` or `@cloudflare/*`.)
- Create `worker/package.json` (`"private": true`, pinned `wrangler`) and generate `worker/bun.lock` via `bun install --cwd worker`. Keep `"worker"` out of root `package.json`'s `workspaces` array so root `bun install` never touches it, and ensure `worker/node_modules` is ignored by `.gitignore`, `biome.json`, `tsconfig.json`, and `bunfig.toml`.
- Add a weekly `bun` update entry for `directory: "/worker"` with `cooldown.default-days: 7` in `.github/dependabot.yml`.
- Keep `/worker` Dependabot PRs verified before merge: in `just ci`, when `worker/package.json` or `worker/bun.lock` changed relative to `origin/main` (or `HEAD~1` in shallow CI), validate `worker/bun.lock` (`bun install --cwd worker --frozen-lockfile` + dry-run check) so an out-of-sync Dependabot update fails `just ci` instead of breaking the next `main` deploy, while ordinary PRs never install `worker/node_modules`.
- Update `wrangler.jsonc`'s `$schema` reference so editors do not break when root `node_modules/wrangler` is absent (point at `./worker/node_modules/wrangler/config-schema.json` or drop the local `node_modules` path).
- Update `justfile`'s `deploy-upload` recipe to run `bun install --cwd worker --frozen-lockfile` and invoke `worker/node_modules/.bin/wrangler deploy --env {{env}}`, and update `README.md`'s local `/voice` `wrangler dev` instructions accordingly.
- Update `.claude/settings.json`'s `permissions.ask` list so every relocated deploy invocation still prompts before deploying (cover `Bash(worker/node_modules/.bin/wrangler deploy*)`, `Bash(*wrangler deploy*)`, and any `bun`/`bunx` `--cwd worker` deploy form alongside the existing `just deploy*` rule).
- Check whether `astro`'s optional `sharp` dependency still installs `@img/sharp-libvips` (~19 MB) into root `node_modules` once `wrangler`/`miniflare` (and root `sharp` via `/quest/m2/drop-moq-submodule.md`) are gone; if so, disable optional `sharp` or configure `passthroughImageService()` since `src/` never uses `astro:assets` / `<Image>`.
- Verify:
  - `just ci` passes cleanly and root `node_modules` contains no `@cloudflare`, `cloudflare`, `miniflare`, or `wrangler` directories (confirming the ~257 MB per-worktree reduction).
  - Run `just build staging`, `bun install --cwd worker --frozen-lockfile`, and `worker/node_modules/.bin/wrangler deploy --env staging --dry-run --outdir .tmp/wrangler-check` directly (never pass extra flags to `just deploy-upload`) to confirm `wrangler.jsonc` bundles cleanly without uploading.

## Related

- `/quest/m2/drop-moq-submodule.md` - also trims root `package.json`, `bun.lock`, `.github/dependabot.yml`, `justfile`, and `.github/workflows/deploy.yml`
- `/quest/m2/fast-deploy-workflow.md` - also updates `.github/workflows/deploy.yml` caching and early-exit flow
