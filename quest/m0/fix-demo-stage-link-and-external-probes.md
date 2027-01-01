# [XS] Remove broken Stage card on /demo and probe first-party demo/bench links

## Goal

`/demo` (`src/pages/demo.mdx`) only lists live, functional demos matching `https://demo.moq.dev/demos.json` (removing the broken `https://demo.moq.dev/stage` 404 card introduced in `#492` before `#505` releases to `moq.dev`), and `scripts/check-external-links.ts` probes first-party `demo.moq.dev` and `bench.moq.dev` links found in built pages alongside `doc.moq.dev`, `moq.pub`, and `moq.watch` so future first-party 404s trigger alerts instead of going unnoticed.

Non-goals: mounting `/stage` locally (tracked in [/quest/m2/mount-stage-demo.md](/quest/m2/mount-stage-demo.md)), removing the live Fleet card or the `demo.moq.dev` intro link, making external-link failures roll back Worker deploys, or probing arbitrary third-party domains.

## Plan

Decided 2027-01-01 (maintainer, audit `/quest-plan`): ✅ partially revert `#492` by removing the dead `https://demo.moq.dev/stage` card from `/demo` and extend `scripts/check-external-links.ts` to probe `demo.moq.dev` and `bench.moq.dev` URLs from built pages (rejected: removing the Stage card without expanding external-link probes; keeping the 404 Stage card until `demo.moq.dev/stage` comes back online).

Steps:

1. In `src/pages/demo.mdx`, delete the Stage card linking to `https://demo.moq.dev/stage` and remove `, a 3D stage` from the frontmatter `description` (which also feeds `<meta name="description">` and `/llms.txt`), while keeping the `demo.moq.dev` intro link and the live Fleet card (`https://demo.moq.dev/fleet`).
2. In `quest/m2/mount-stage-demo.md` step 3, update the `src/pages/demo.mdx` bullet back from repointing an existing Stage card to adding the `/stage` card and restoring `"a 3D stage"` in the frontmatter `description` when Stage launches.
3. In `scripts/check-external-links.ts`:
   - Generalize URL extraction beyond `doc.moq.dev` to also collect `https://demo.moq.dev/...` and `https://bench.moq.dev/...` URLs from the built non-blog pages, `llms.txt`, and `public/_redirects` (keeping deduplication, `#hash` stripping, punctuation cleanup, and `:splat` expansion).
   - Keep `moq.pub`/`moq.watch` (or staging `new.moq.pub`/`new.moq.watch`) embed targets unchanged and report each target's kind clearly in failure annotations.
4. Update `scripts/check-external-links.test.ts` to prove extraction, deduplication, and failure reporting for `demo.moq.dev` and `bench.moq.dev` URLs (including verifying an injected 404 on a `demo.moq.dev` URL fails `runProbe`).
5. Update `worker/README.md` so the post-deploy link-probe description lists `demo.moq.dev` and `bench.moq.dev` alongside `doc.moq.dev` and `moq.pub`/`moq.watch`.
6. Run `just ci` and verify `bun scripts/check-external-links.ts live dist` passes against live `doc.moq.dev`, `demo.moq.dev`, `bench.moq.dev`, `moq.pub`, and `moq.watch`.

## Related

- [/quest/m2/mount-stage-demo.md](/quest/m2/mount-stage-demo.md) - adds the `/stage` card on `/demo` once the live Stage producer is running
- [/quest/m2/release-2027-post.md](/quest/m2/release-2027-post.md) - production release PR `#505` should include this fix so `/demo` does not ship a 404
- [/quest/m0/harden-deploy-pipeline.md](/quest/m0/harden-deploy-pipeline.md) - avoids rebuilding `dist/` in the `external-links` workflow job
