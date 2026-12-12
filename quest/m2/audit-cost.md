# [L] Audit build and CI cost

## Goal

The merge gate, tests, builds, and shipped artifacts each earn their cost, with regressions since the last baseline fixed or added as follow-ups. Dependencies belong to [the deps audit](/quest/m2/audit-deps.md), instruction size to [the instructions audit](/quest/m2/audit-instructions.md), and scheduled or dispatched jobs plus cache hit rates and cold builds to [the CI audit](/quest/m2/audit-ci.md).

## Plan

- CI: table every workflow and job the CI audit does not own by unique signal, visibility (gate, alert, or invisible log), and runner minutes (sum job timings; group failures by root cause).
- Merge gate (`just ci`): slowest, flakiest, or low-signal steps, compile time included. Fix flakes at their root cause rather than deleting tests.
- Tests: per-test timing weighed against bug-catching value.
- Build and dev loop: cold and incremental build time of each site (repeat an edit before timing), edit-to-signal latency, and recurring flake retries.
- Artifact size: growth in shipped bundles, fonts, and images, attributed by package or page.
- Compare like with like (same target, profile, and cache state), preferring recorded history over noisy reruns, and vet results with `quest context perf`. Delete what doesn't earn its cost (noting its measured cost in the PR) or add follow-up quests for structural wins. Feature or build-vs-runtime trade-offs are maintainer decisions under PR `## Waiting`. Record baselines (commits, hosts, numbers) and rejected approaches in the PR.

## Role

- advice
