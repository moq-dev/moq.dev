# [S] Parallelize just ci, avoid per-commit Nix bun-version evals, and make dev agent-safe

## Goal

`just ci` runs its independent post-install checks in parallel and avoids re-evaluating Nix and rebuilding `bun-version.drv` on every commit (cutting merge-queue `just ci` from ~13s to ~5–6s and eliminating concurrent Nix evaluator RSS spikes and daemon contention across parallel agents), and `just dev` / `just prod` run cleanly across concurrent agent sessions without mutating `bun.lock` or opening desktop browser tabs.

Non-goals: dropping the Bun version parity invariant between `package.json` (`packageManager`) and `flake.lock`, bypassing `bun install --frozen-lockfile`, or changing `kixel-ai/quest`'s `mkFlake` upstream (tracked in [kixel-ai/quest#2905](https://github.com/kixel-ai/quest/issues/2905) and [kixel-ai/quest#2906](https://github.com/kixel-ai/quest/issues/2906)).

## Plan

Decided (agent, internal tooling): keep `bun install --frozen-lockfile` unconditional in `just install` (relying on `/quest/m2/drop-moq-submodule.md` to eliminate the slow `postinstall` Nix build without risking stale installs), parallelize independent post-install stages inside `just ci`, verify `packageManager` directly against `bun --version` under `GITHUB_ACTIONS` (where `queue-build.yml` enters a fresh `nix develop` shell at the exact revision) while gating the local `nix build .#checks.$system.bun-version` check on a worktree-local `(flake.nix, flake.lock, package.json)` hash stamp so shells entered at an older revision still pass when the revision's own pins agree, and make `just dev` / `just prod` use `just install` and suppress `--open` when non-interactive or when `CI` / `NO_OPEN` is set.

Steps:

- Keep `just install` running `bun install --frozen-lockfile` unconditionally (never skip via a lockfile stamp, which would miss `moq` submodule libav updates, `bun update` drift, or `package.json`/`bun.lock` mismatches).
- Add a Bun-pin check recipe (or helper script) invoked by `just ci`:
  - Under `GITHUB_ACTIONS=true` (where `queue-build.yml` enters a fresh `nix develop` shell at the exact candidate revision), compare `package.json`'s `packageManager` (`bun@<ver>`, stripping any `+sha...` suffix) against `bun --version` directly in `<10ms`, skipping the redundant `nix eval` + `nix build`.
  - Locally (when `GITHUB_ACTIONS` is unset, so a developer's shell may have been entered at an older `flake.lock`), do not fail against the inherited shell's `bun --version`; instead compute a SHA-256 digest of `flake.nix`, `flake.lock`, and `package.json` and run `system=$(nix eval --raw --impure --expr builtins.currentSystem) && nix build --no-link ".#checks.$system.bun-version"` only when `.tmp/bun-version.stamp` is missing or stale, updating the stamp on success.
- Refactor `just ci` so `just install` runs first, then all independent verification stages run concurrently (collecting exit codes and printing clear failure output if any stage fails):
  - `bunx biome check`
  - `bunx tsc --noEmit --runExternalCode`
  - `quest check`
  - `bun test`
  - `just build live && bun scripts/check-pages.ts`
  - the Bun-pin check above
- Update `just dev *args` and `just prod mode="live" *args` in `justfile`:
  - Replace `bun i` in `just dev` with `just install` so starting a dev server never mutates `bun.lock`.
  - Pass `mode` through to `(build mode)` in `just prod mode="live" *args: install (build mode)` (so `just prod staging` builds and previews staging rather than serving a live build), forward `"$@"` to `astro dev` / `astro preview` (e.g. `just dev --port 0 --mode staging`, `just prod staging --port 0`), and pass `--open` only when stdout is a TTY (`[ -t 1 ]`) and `CI` and `NO_OPEN` are unset.
  - Update `README.md`'s Development table to document the parallel `just ci` behavior, `just dev` / `just prod` argument forwarding (`--port`, `mode`), and `NO_OPEN`.
- Verify:
  - Run `just ci` twice consecutively: confirm all checks pass, measure the wall-clock reduction (~13s -> ~5–6s on warm runs), and confirm the second local run skips `nix build` via `.tmp/bun-version.stamp`.
  - Temporarily mismatch `packageManager` in `package.json` and confirm `just ci` fails under both local (stamped Nix check) and `GITHUB_ACTIONS=true` (direct `bun --version` check); restore it and confirm `.tmp/bun-version.stamp` invalidates when `flake.lock` changes.
  - Confirm `NO_OPEN=1 just dev --port 0` and `NO_OPEN=1 just prod staging --port 0` start cleanly without touching `bun.lock` or launching a browser.

## Related

- `/quest/m2/drop-moq-submodule.md` - removes the `postinstall` `@moq/libav` Nix build from `bun install`
- `/quest/m2/bun-1-5.md` - replaces `bunx tsc --noEmit --runExternalCode` with `bun check` in `justfile`
- [kixel-ai/quest#2905](https://github.com/kixel-ai/quest/issues/2905) - upstream `mkFlake` fix to isolate `package.json` in `checks.bun-version`
- [kixel-ai/quest#2906](https://github.com/kixel-ai/quest/issues/2906) - upstream `mkFlake` fix to use `pkgs.mkShellNoCC` for pure JS/TS repos
