# [M] Audit scheduled CI and cold builds

## Goal

Scheduled, release-gate, and dispatched CI runs only essential signal, and every CI job runs warm. Other workflows' signal and runtime, test timing, the dev loop, and artifact size belong to [the cost audit](/quest/m2/audit-cost.md); release branching and merge-queue mechanics are out of scope.

## Plan

- Jobs: table every scheduled, release-gate, and dispatched workflow and job by 30-day pass rate, p50 duration, cache hit % per layer (Nix binary cache, compiler cache, `quest test` task cache), 30-day job-hours, unique bugs caught in 90 days, and runner class, reading run history from the forge API rather than rerunning.
- Cold builds: any job (merge queue included) building from scratch where a cache should hit is a bug; find why it missed (key churn, unpinned inputs, missing substituter or credentials, non-hermetic task) and fix it here.
- Bisects and dispatches run only the single failing task, never a whole workflow. A job red most of the last 30 days gets its root cause fixed or a follow-up quest.
- Delete redundant or low-signal jobs another job on the same branch still covers, noting their measured job-hours and bugs caught in the PR; vet measured speedups or regressions with `quest context perf`. Dropping a platform, feature, or release target is a maintainer decision under PR `## Waiting`.
- Fix mechanical findings in the PR; add structural fixes as follow-up quests. Record baselines (wall-clock p50/p90, cache hit % per layer, job-hours) and intentional exclusions in the PR.

## Role

- advice
