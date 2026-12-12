# [M] Audit the docs

## Goal

All repository docs outside `quest/` (READMEs, runbooks, site pages describing the code, comments, snippets, and export doc comments) match the code.

## Plan

- Stale claims: check pages claim by claim against the code, especially lists of packages, features, platforms, or options (point to the source instead of repeating lists).
- Broken examples: verify commands with `--help`, option and property names, and that snippets build.
- Broken links: verify local targets and external URLs (GET with a browser user agent, not HEAD; check package registries via their API).
- Check deployed sites and external services read-only. Fix errors in the PR and record the audited commit as the baseline in the PR.

## Role

- advice
