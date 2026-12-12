# [L] Audit invariants

## Goal

The invariants that matter most here are identified, ranked by violation cost (broken pages or broadcasts, leaked credentials, lost data), and verified: what must hold, where code relies on it, and what breaks if it's false.

## Plan

- Look for assumptions in comments and names, check-then-write races, retried or replayed writes, concurrent writers, values two components must agree on, persisted state transitions, and arithmetic on peer input.
- Verify each by what prevents violations (types, single owner, constraints), property tests of pure functions, or controlled event sequences. Before trusting a new check, show it fails on a scratch broken variant of what it checks.
- Query deployed state only through an authorized read-only method (otherwise list it under PR `## Waiting`), reporting only sanitized queries and counts.
- Preserve minimal failing inputs as regression tests (or in a fix quest), and add follow-up quests for tooling with its cost. Record coverage and gaps in the PR. If no invariants warrant the audit, propose deleting this quest under PR `## Waiting`.

## Role

- advice
