# [S] Split art tools out of the default Nix shell

## Goal

The default `flake.nix` dev shell carries only the lightweight web/CI toolchain
(`nodejs_24` plus `quest.lib.mkFlake`'s presets) without pulling Playwright,
Chromium, ImageMagick, librsvg, and potrace into every `direnv`, agent worktree,
and Kixel Queue CI run, while `just cards`, `just og`, and `just trace` run inside a
dedicated `devShells.art` shell transparently.

Non-goals: changing `.github/workflows/deploy.yml` (stays on `oven-sh/setup-bun@v2`
+ `nixpkgs#just^out` so ephemeral `ubuntu-latest` runners avoid downloading Nix
`stdenv`, `nodejs_24`, `git`, and `gh` on every deploy), changing the Bun pin
(`/quest/m2/bun-1-5.md`), or modifying `just ci`'s multi-site build coverage
(`/quest/m0/ci-build-all-sites-and-clean-manifests.md`).

## Plan

Verified against `flake.nix`, `justfile`, `tools/cards/render.ts`,
`tools/cards/README.md`, `tools/drawn/trace.ts`, and `quest.lib.mkFlake`
(`nix/mk-flake.nix`):

- **Split heavy art/Playwright tools into `devShells.art` (`flake.nix:25-58`)**:
  - `quest.lib.mkFlake` merges `own.devShells` alongside `default` and passes
    `mkShell` to `perSystem`.
  - Keep `shell.packages = [ pkgs.nodejs_24 ];` in the default shell (alongside
    `mkFlake`'s `bun`, `just`, `gh`, `git`, `jq`, and linters).
  - Move `imagemagick`, `librsvg`, `potrace`, `PLAYWRIGHT_NODE_PATH`, and
    `PLAYWRIGHT_BROWSERS_PATH` (including the Linux Chromium-only override and
    `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true"`) into `devShells.art`,
    built with `mkShell` and including `pkgs.bun`, `pkgs.nodejs_24`, and `pkgs.just`
    so `.#art` is self-contained.
  - Update `justfile`'s `cards`, `og`, and `trace` recipes (using bash shebang
    recipes with `"$@"` forwarding to preserve quoting):
    - `cards` and `og` run directly when `PLAYWRIGHT_NODE_PATH` and
      `PLAYWRIGHT_BROWSERS_PATH` are already set, and otherwise invoke
      `nix develop .#art --command ...`.
    - `trace` runs directly when all three tools invoked by `tools/drawn/trace.ts`
      (`potrace`, `magick`, and `rsvg-convert`) are already on `PATH`, and otherwise
      invokes `nix develop .#art --command ...`.
    - This preserves the one-command `just cards` / `just og` / `just trace`
      workflow while keeping `direnv`, `queue-build.yml`, and agent worktrees free
      of Chromium and ImageMagick.
  - Update every devshell message and comment that tells callers to run inside the
    default devshell for Playwright:
    - `tools/cards/render.ts:749` (`PLAYWRIGHT_NODE_PATH is unset; run inside the art devshell (nix develop .#art)`)
      and `tools/cards/render.ts:2-3`
    - `justfile:45-46`
    - `tools/cards/README.md:12`
- **Verify**:
  - Confirm `nix develop --command just ci` succeeds without Playwright, Chromium,
    or tracing tools in the default shell environment.
  - Confirm `just cards` (or a single card slug) and `just trace` work transparently
    from the default shell via `.#art`, and fail cleanly only if `.#art` is bypassed
    directly without `PLAYWRIGHT_NODE_PATH`.

## Related

- [Build all three sites in just ci and simplify workspace manifests](/quest/m0/ci-build-all-sites-and-clean-manifests.md) - pairs with this shell split to keep `just ci` fast while covering all three sites
- [Audit build and CI cost](/quest/m2/audit-cost.md) - tracks shell materialization and CI runner minutes
