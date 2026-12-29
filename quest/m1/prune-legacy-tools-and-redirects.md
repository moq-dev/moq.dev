# [S] Prune unmaintained tools/rind, default-shell python3, and dead OG redirects

## Goal

Remove dead provenance scripts, unnecessary default-shell tooling, and
zero-traffic legacy redirects:

- `tools/rind/` (`refresh.ts`, `runtimes.sh`, `runtimes.mjs`, `README.md`) is
  deleted (the `/blog/rind` post stays frozen and git history holds the snapshot
  scripts).
- `pkgs.python3` is removed from `flake.nix`'s default shell (and `Python 3`
  from `README.md`'s setup requirements).
- The 16 legacy `/og/blog/*.png` redirects in `public/_redirects:1-17` (from
  the removed SVG-cover rasterizer) are checked against Cloudflare zone
  analytics; zero-traffic entries are deleted (keeping only any actively-hit
  URL with a dated retirement note, or dropping all 16 if traffic is zero).

Non-goals: modifying `/blog/rind` (`src/pages/blog/rind.mdx`) or its frozen
`src/components/rind/data/*.json` files, touching non-OG redirects in
`public/_redirects:19-34` (`/setup/upgrade`, `/bin/relay/auth`,
`/.well-known/agent-skills/*`, `/source`, `/issues`), or removing `PUBLIC_API_URL`.

## Plan

Decided 2026-12-29 (maintainer): ✅ delete unmaintained `tools/rind/` +
`pkgs.python3` from `flake.nix` and audit/retire zero-traffic legacy
`/og/blog/*.png` redirects in `public/_redirects` (rejected: keeping
`tools/rind/` and `pkgs.python3` in every dev/CI shell for a frozen blog post;
keeping dead OG redirects indefinitely).

Steps:

- **Delete `tools/rind/` and drop `pkgs.python3` from `flake.nix`**:
  - Remove `tools/rind/` completely and drop its reference from `README.md`'s
    layout table.
  - Remove `pkgs.python3` and its comment from `flake.nix`, and remove
    `Python 3` from `README.md`'s Setup section.
  - Confirm nothing else in `justfile`, `scripts/`, `src/`, `tools/`, or
    `.github/workflows/` invokes `python3`.
- **Audit and prune `public/_redirects:1-17`**:
  - Query Cloudflare GraphQL Analytics (via `bws exec -e CLOUDFLARE_OBSERVABILITY_TOKEN=cloudflare-observability-token`,
    reusing the zone tag from `tools/agent-traffic/report.ts`) across short
    recent windows (e.g., 1–7 days) for requests matching the 16
    `/og/blog/.../*.png` redirect paths, inspecting `avg { sampleInterval }`
    for every query.
  - Only delete a redirect when the query is unsampled (`sampleInterval === 1`)
    and returns zero hits across the checked windows; treat any sampled zero
    (`sampleInterval > 1`) as inconclusive and keep the redirect (recording the
    measured counts and `sampleInterval` in the PR description).
- Verify:
  - Run `just ci` (including `/blog/rind` build and OG card checks) and confirm
    `nix develop --command just ci` passes without `python3` in the dev shell.

## Related

- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - sibling cleanup quest (updated to defer `tools/rind/` and `pkgs.python3` here)
- [/quest/m0/verify-dist-staging-and-worker.md](/quest/m0/verify-dist-staging-and-worker.md) - validates remaining `public/_redirects` rules mechanically
