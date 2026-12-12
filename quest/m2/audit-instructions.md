# [XL] Audit agent instructions

## Goal

Every file agents load from this repository (`AGENTS.md` and `CLAUDE.md` at all depths, `CONTRIBUTING.md`, `REVIEW.md`, skills and their descriptions, path-scoped rules, and hook context) is concise, consistent, aligned with current harness and model guidance, and effective. Machine-level or upstream-shipped files (such as `quest`'s skill stubs) are reported as issues on the repository that owns them. New mistakes don't become rules here, and model selection is out of scope.

## Plan

- Gather since the last baseline (or the past month): models and harnesses from PR `## Models` and review records; official guidance linked from `quest guide prompting` plus current pages for any other harness seen; evidence from review findings, `quest usage --since`, this repository's user corrections (`quest messages --since`), and session transcripts. Read no other repository's data, and give counts and paraphrase rather than quotes.
- Look for harness load budgets (file sizes, skill-description and skill-list caps), files a harness fails to load, contradictions, duplicates, broken commands, flags, paths, or links, rules ignored or unused in the evidence, and gaps against current guidance.
- Replace mechanically enforceable prose with architecture, types, tests, or lints whose message names the fix, deleting the replaced prose.
- Cut, consolidate, and rewrite in the PR, adding a rule only when cutting or merging won't fix a finding. `/quest-review` and the pick prompt (showing exact wording) serve as user agreement for routine trims; leave every consequential choice under PR `## Waiting`. If this repository has too few instructions to warrant the audit, propose deleting this quest under PR `## Waiting`.
- Record the cutoff date and commit, hosts read, measured sizes per harness, guidance read dates, and kept-rule justifications in the PR.

## Role

- advice
