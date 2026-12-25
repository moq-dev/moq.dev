# [S] Adopt Bun 1.5 and switch just check to bun check

## Goal

Once the shared Quest flake pin ships Bun 1.5+, this repository runs on
Bun 1.5+ and `just check` type-checks `.ts`, `.tsx`, and `.astro` files through
`bun check --no-script --runExternalCode`, with `just ci` passing cleanly.

## Plan

Decided (triage): adopt Bun 1.5 and switch `just check` to
`bun check --no-script --runExternalCode` once
[kixel-ai/quest#2226](https://github.com/kixel-ai/quest/issues/2226) ships
Bun 1.5+ (rejected: bumping only the Bun pin while keeping `tsc`; closing
without adopting `bun check`).

Steps:

- Update the `quest` flake input (`flake.lock`) once `kixel-ai/quest` ships
  Bun 1.5+, and bump `packageManager` in `package.json` in the same commit to
  match `pkgs.bun.version` (`just ci` builds the flake's `bun-version` check,
  which fails if the Nix Bun version and `packageManager` disagree, and
  `.github/workflows/deploy.yml` reads `package.json` via `bun-version-file`).
  Update `@types/bun` in `package.json` to match Bun 1.5+.
- Replace `bunx tsc --noEmit --runExternalCode` in `justfile`'s `check` recipe
  with `bun check --no-script --runExternalCode`. Test whether `-i` incremental
  caching works cleanly with `@astrojs/ts-content-mapper` (configured in
  `tsconfig.json`) and include `-i` only if incremental runs catch `.astro`
  errors accurately without leaving untracked cache artifacts.
- Inject a type error into an `.astro` file, verify `just check` catches it
  through `@astrojs/ts-content-mapper`, and remove it (matching
  [moq-dev/moq.dev#202](https://github.com/moq-dev/moq.dev/pull/202)).
- Check whether `typescript` in `package.json` is still needed by
  `@astrojs/ts-content-mapper`, Astro, or other dev tools before removing it;
  leave it installed if anything still resolves it.
- Run `just ci` (`bun check`, `biome check`, `quest check`, `bun test`,
  `bun astro build --mode live`, `check-og.ts`, `check-pages.ts`, and the
  flake's `bun-version` check) and fix any Bun 1.5 behavior changes surfaced
  in tests or scripts (such as `bun test` async assertion `await`s or
  `Bun.spawnSync().exitCode`).

## Waiting

- kixel-ai/quest:
  [kixel-ai/quest#2226](https://github.com/kixel-ai/quest/issues/2226) ships
  Bun 1.5+ in the shared `quest` flake input; check once the issue closes and
  the `quest` flake's `nixpkgs` provides Bun 1.5+ (check with
  `nix flake metadata` / `pkgs.bun.version`).

## Closes

- [#372](https://github.com/moq-dev/moq.dev/issues/372)

## Related

- [Move TypeScript to 7.1 stable](/quest/m2/typescript-stable.md) - updates the `typescript` devDependency pin until `bun check` replaces `tsc`
