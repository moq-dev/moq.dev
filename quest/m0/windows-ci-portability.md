# [XS] Fix Windows path and tar portability bugs and document Nix CI requirement

## Goal

Fix the three POSIX-only path/`tar` bugs in `scripts/check-pages.ts`, `src/lib/invariants.test.ts`, and `just link-probe` (with synthetic Windows `\` path regression tests so regressions fail on Linux CI), and document in `README.md` that full `just ci` (`_bun-pin`, `_smoke`) requires Nix on Linux or macOS without weakening CI gates.

Non-goals: adding a parallel Windows Playwright or non-Nix `just ci` toolchain, weakening or splitting CI gates, or changing `flake.nix` or `.github/workflows/queue-build.yml` runner targets.

## Plan

Decided 2027-01-02 (afk, /quest-afk): ✅ keep full `just ci` strictly Nix-backed on Linux/macOS (documenting that requirement in `README.md` with no parallel Windows Playwright/non-Nix fallback or weakened CI subset), and fix the three small POSIX-only path/`tar` bugs in-repo with synthetic `\` path regression tests (rejected: adding a duplicate Windows Playwright/non-Nix `just ci` toolchain; leaving the three path/`tar` bugs unfixed).

Steps:

1. **`scripts/check-pages.ts` backslash glob paths**: At `scripts/check-pages.ts:168`, normalize `new Bun.Glob("**/*").scanSync({ cwd: dir, dot: true })` entries with `.replaceAll("\\", "/")` before prefixing `/` (matching `scripts/check-external-links.ts:181`, `scripts/deploy-smoke.ts:223`, and `worker/check-dist.mjs:68`) so `route()` (`scripts/check-links.ts:6-8`), `checkLinks()`, and `checkMedia()` (`scripts/check-pages.ts:161`) always receive POSIX-style `/...` keys. Export the path-inventory helper and add synthetic Windows `\` path regression tests in `scripts/check-pages.test.ts`.
2. **`just link-probe` and `scripts/link-probe.test.ts`**: Replace the GNU `tar` copy step in `justfile:281-291` (`tar -C "$dist" -cf - --null -T <(cd "$dist" && find ...)`) with a Bun copy step (`Bun.Glob` + `mkdir`/`cp` or a small Bun helper) so Windows `C:\...` paths do not fail. In `scripts/link-probe.test.ts:28` and `46-52`, stop interpolating `join(root, "fetch.js")` unquoted into `sh -c` (which strips `\` on Windows); pass the preload path safely via env/argv or invoke `bun` directly via `Bun.spawnSync` while still testing the workflow command from `.github/workflows/deploy.yml`, and place `fetch.js` in a subdirectory with a space and (on POSIX) a `\` in its name so Linux CI catches unquoted shell interpolation regressions.
3. **`src/lib/invariants.test.ts` path separator assumptions**: Normalize paths with `.replaceAll("\\", "/")` in `findMotionBypass` (`src/lib/invariants.test.ts:60-71`), `findUnscopedTailwind` (`src/lib/invariants.test.ts:74-81`), and the glob scans (`src/lib/invariants.test.ts:117-120`, `144-147`, `160-163`). In `findUnscopedTailwind`, replace `!target.startsWith(\`${src}/\`)` with a separator-aware boundary check using `path.relative(src, target)` (`rel.startsWith("..") || path.isAbsolute(rel)`), parameterized on `path` (defaulting to `node:path`) so a Linux regression test using `path.win32` catches any revert to `/` prefix matching. Add regression cases in `src/lib/invariants.test.ts` (around line 213) with synthetic Windows `\` paths (`src\\lib\\motion.ts`, `src\\components\\a.tsx`, `src\\layouts\\a.css`, plus `path.win32` boundary checks).
4. **Document Nix/Linux/macOS requirement in `README.md`**: Update `README.md:49-79` to state clearly that full `just ci` (`_bun-pin` at `justfile:89-112` and `_smoke` at `justfile:78-84` / `scripts/smoke.ts:12-15` / `flake.nix:37-55`, matching `.github/workflows/queue-build.yml:17-28`) requires Nix on Linux (x86-64/ARM64) or Apple Silicon macOS and that Windows hosts are not supported for full `just ci`, while portable checks (`just test`, `just build`, `scripts/check-pages.ts`, and `just check` with `quest` on `PATH`) run natively without Nix.
5. **Verify**: Confirm the new synthetic `\` regression tests fail on the unfixed helpers, then run `just ci` cleanly.

## Closes

- [#525](https://github.com/moq-dev/moq.dev/issues/525)
