# [L] Adopt moq's infra/ workers and bucket configs

## Goal

`moq-dev/moq.dev` owns and deploys the six remaining Cloudflare Workers and
bucket configurations moved out of `moq-dev/moq` (`infra/apt`, `infra/rpm`,
`infra/go`, `infra/maven`, `infra/moq-sh`, and `infra/corpus`), with zero
downtime on live domains (`apt.moq.dev`, `rpm.moq.dev`, `go.moq.dev`,
`maven.moq.dev`, `moq.sh`, `corpus.moq.dev`), CI checks covering the Workers,
and the publish/trigger workflow contract `moq-dev/moq` needs before deleting
its `infra/` directory.

Non-goals: changing live public endpoints or URLs, touching `nix.kixel.quest`
or `mbx` (owned by `moq-dev/moq`'s `retire-infra-nix` quest), or deleting
`infra/` in `moq-dev/moq` (tracked by
[moq-dev/moq: extract-infra-to-moq-dev](https://github.com/moq-dev/moq/blob/main/quest/0.24/extract-infra-to-moq-dev.md)).

## Plan

Decided 2026-12-11 (maintainer, `/quest-plan` in
[moq-dev/moq#11331](https://github.com/moq-dev/moq/pull/11331)): ✅ move all six
remaining `infra/{apt,rpm,go,maven,moq-sh,corpus}` directories from
`moq-dev/moq` into `moq-dev/moq.dev` once `retire-infra-nix` removes
`infra/nix` and `infra/mbx` (rejected: creating a new `moq-dev/infra` repo;
moving only Workers while leaving upload scripts; keeping `infra/` in `moq`).

Steps:

- Copy `infra/{apt,rpm,go,maven,moq-sh,corpus}`, `infra/README.md`, and
  `infra/justfile` (trimmed to those six modules) from `moq-dev/moq` into
  `infra/` here, wiring `mod infra` into the root `justfile`. Omit the
  completed one-time `just infra go backfill` recipe and its docs (which
  depended on `../../sh/go/modzip` outside `infra/`), keeping the ongoing
  upload and verify tools.
- Integrate the Worker packages cleanly with this repo's Bun/Biome/TypeScript
  checks and `just ci` so regressions in `infra/` fail local checks and the
  merge queue.
- Move the `moq.sh` deploy automation (`.github/workflows/moq-sh.yml` triggered
  on `push` to `release` and `workflow_dispatch` with `--ref release`, matching
  `moq-dev/moq`'s `sh/gh/trigger-repo-publish.sh`; do not use
  `repository_dispatch`, which always runs on `main`) and document the exact
  thin publish/trigger interface for `moq-dev/moq` (`apt`, `rpm`, `go`,
  `maven`, `moq-sh`, `corpus`). Keep PR/branch workflows read-only and scope
  any deploy/write secrets to protected Environments.
- Update `README.md`, `quest/README.md` (which currently scopes the tree to the
  three sites), `AGENTS.md` (extending the ask-before-deploy rule to cover
  `just infra * deploy` alongside `just deploy*` and `wrangler deploy`), and
  `worker/vanity.ts` comments (which currently cite `infra/go in moq-dev/moq`).
- Ask the maintainer before any manual Worker deploy (`just deploy*` /
  `wrangler deploy`), then verify every live domain (`apt.moq.dev`,
  `rpm.moq.dev`, `go.moq.dev`, `maven.moq.dev`, `moq.sh`, `corpus.moq.dev`)
  serves identically from `moq-dev/moq.dev` before closing #347 so
  `moq-dev/moq` can proceed with `extract-infra-to-moq-dev`.

## Waiting

- moq-dev/moq: [Hand off infra/nix and infra/mbx](https://github.com/moq-dev/moq/blob/main/quest/m3/ci/retire-infra-nix.md)
  deletes `infra/nix/` and `infra/mbx/` from `moq-dev/moq`; check once neither
  directory exists on `moq-dev/moq`'s `main`.

## Closes

- [#347](https://github.com/moq-dev/moq.dev/issues/347)
