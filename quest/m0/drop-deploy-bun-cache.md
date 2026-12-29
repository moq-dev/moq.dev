# [XS] Drop Bun cache from deploy.yml

## Goal

`.github/workflows/deploy.yml` no longer uses `actions/cache` (or its
`zizmor: ignore[cache-poisoning]` suppression), keeping only the `early-tip`
and pre-upload `tip` guards while staging and live deploys stay fast and
clean.

Non-goals: removing `early-tip` or the pre-upload `tip` check, changing the
`concurrency` group, or splitting `deploy.yml` into multiple jobs.

## Plan

Decided 2026-12-29 (maintainer): ✅ drop `actions/cache` and its
`zizmor: ignore[cache-poisoning]` suppression from `.github/workflows/deploy.yml`,
keeping only `early-tip` (rejected: keeping `actions/cache` without
`restore-keys` / `worker/bun.lock`; leaving `deploy.yml` as-is).

Context: [#433](https://github.com/moq-dev/moq.dev/pull/433) merged before
[#437](https://github.com/moq-dev/moq.dev/pull/437) dropped the `moq` submodule
and Nix. Post-`#437` production runs spend 7s on an exact cache hit
(run `52462170476`: 5s restore + 1s install + 1s post) and 11–12s on a lockfile
miss (runs `52443100703` and `52458279442`), while `restore-keys` accumulates
old package tarballs across weekly ~257 MB Wrangler bumps without pruning.

Steps:

- Remove the `actions/cache` step (and its `# zizmor: ignore[cache-poisoning]`
  comment) from `.github/workflows/deploy.yml`.
- Keep `early-tip`, `actions/checkout`, `extractions/setup-just`,
  `oven-sh/setup-bun` (`no-cache: true`), `bun install --frozen-lockfile`,
  `just build "$MODE"`, `tip`, and `just deploy-upload "$MODE"`.
- Verify:
  - Run `actionlint` and `zizmor` on `.github/workflows/deploy.yml` (confirm
    zero diagnostics and no cache-poisoning suppression remaining).
  - Run `just ci`.
  - After landing to `main`, confirm the staging `deploy.yml` run succeeds and
    record the uncached `bun install` + `deploy-upload` step durations.

## Related

- [/quest/m0/ci-worker-and-process-hygiene.md](/quest/m0/ci-worker-and-process-hygiene.md) - also reduces `/worker` Dependabot churn
