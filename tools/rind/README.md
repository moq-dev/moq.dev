# `/blog/rind` snapshot data

> Frozen snapshot: `src/components/rind/data/*.json` is the November 2026 `/blog/rind` launch snapshot. Published blog posts stay frozen, and `tools/rind/refresh.ts` is kept for provenance rather than maintained for newer `kixel-ai/rind` report schemas.

The interactive charts in `src/pages/blog/rind.mdx` read four JSON files in `src/components/rind/data/`. Each file records its source commit, host, CPU, and date.

## Build cost and libraries (`build.json`, `libraries.json`)

Generated from a `rind` checkout after its nightly `bench` run and `admin/bench-report` collection:

```bash
bun tools/rind/refresh.ts build <rind>       # build.json from benchmarks/data/<host>.json build_cost
bun tools/rind/refresh.ts libraries <rind>   # libraries.json from timings, benchmarks/verified.toml, and admin/bench-report (needs python3)
```

- `build` omits any host whose report skipped build cost (for example when the host was busy) and warns about it.
- `libraries` covers the four hosts in `refresh.ts`'s `HOSTS` (including Apple M4, where `rind` is timed with DIT held across each batch).
- End-to-end proofs come from `benchmarks/verified.toml`; partial proofs (a verified core routine under unproven glue) are recorded per architecture in `refresh.ts`'s `PARTIAL`.

## Runtimes (`runtimes.json`)

Measured by release-building Bun twice from the same commit — stock and with the `rind` prototype branch — on a Linux host (the published snapshot ran on a shared host; see `source.load` and `source.note` in `src/components/rind/data/runtimes.json`). Inside Bun's `nix develop` shell, `BUN_TOOLCHAIN_RUST` was set to the nightly in Bun's `rust-toolchain.toml` (via `rust-overlay`) with `nasm` on `PATH` before `bun run build:release`, then timed on one pinned core across five alternating rounds:

```bash
tools/rind/runtimes.sh <core> <bun-base>/build/release/bun <bun-rind>/build/release/bun <out>
```

After adding the two Bun commits and the `rind` release (0.2.1+) under `bun` in `<out>/source.json`, the medians were compiled with:

```bash
bun tools/rind/refresh.ts runtimes <out> <out>/*.tsv
```

## AI tally (`tally.json`)

Contains the Claude Opus 5.5 subset of the final tally in [kixel-ai/rind#499](https://github.com/kixel-ai/rind/pull/499) (recorded in `tally.json` under its former `moq-dev/rind` URL), fixed at the November 7, 2026 14:32:11 PT cutoff. Agent hours count Claude Code sessions; human hours retain the tally's maintainer estimate.
