# [S] Fix deleted moq-e2ee, Whisper, HLS, and /demo live-export drift

## Goal

Live non-blog pages on `moq.dev` stop advertising deleted upstream features
(`moq-e2ee`, in-browser Whisper captions) or unpublished crates (`docs.rs/moq-boy/`),
accurately describe `hang` CMAF framing and `moq export hls`, and ship `/demo`
`moq export fmp4` commands that join live instead of replaying up to 30 s of
retained history.

Non-goals: writing new marketing taglines (keep copy factual per `AGENTS.md`),
duplicating fixes already owned by
[fix-broken-links-and-claims](/quest/m1/fix-broken-links-and-claims.md) or
[update-demo-and-embed-recipes](/quest/m1/update-demo-and-embed-recipes.md),
deciding whether to keep or remove `/huh` Section 4's interactive E2EE toggle
itself (owned by
[post-release-errata-and-huh-e2ee](/quest/m1/post-release-errata-and-huh-e2ee.md)),
or bumping the `moq` submodule.

## Plan

Verified against `moq-dev/moq` `main` (`c0bb2597b7`):

- `src/pages/index.astro` (line 71):
  - `moq-e2ee`, `js/e2ee`, and `draft-lcurley-moq-e2ee.md` were deleted in
    [moq-dev/moq#13615](https://github.com/moq-dev/moq/pull/13615).
  - Update the `Secure` feature item (`"Use TLS, JWTs, and optional end-to-end encryption."`)
    to state accurately what MoQ ships today (TLS 1.3 transport encryption and
    scoped JWT/mTLS authorization, without claiming an upstream E2EE layer).
- `src/pages/huh.astro` (lines 187–191) and `src/components/huh/demand.ts` (line 32):
  - Remove the deleted `moq-e2ee` project-draft claim from Section 4's fine
    print (`"End-to-end encryption is a separate project draft, moq-e2ee..."`)
    and from the `opaque()` doc comment in `demand.ts`, reframing the existing
    paragraph factually around generic application-layer payload encryption and
    opaque track names (leaving whether to keep or remove the interactive
    toggle itself to
    [post-release-errata-and-huh-e2ee](/quest/m1/post-release-errata-and-huh-e2ee.md)).
- `src/pages/conferencing.astro` (line 25):
  - Remove the leftover `"run in-browser Whisper captions,"` phrase from the
    `Full pipeline control in the browser` bullet (missed when
    [moq-dev/moq.dev#379](https://github.com/moq-dev/moq.dev/pull/379) dropped
    stale `hang.live` feature claims on line 53).
- `src/pages/distribution.astro` (line 39):
  - Update `"Hang carries CMAF, and the HLS gateway serves any broadcast as HLS
    from the relay's cache so existing players keep working while you migrate."`
    to match `doc/concept/hang.md` and `doc/bin/hls.md`: `hang` supports
    optional CMAF framing (`container.kind = "cmaf"`, alongside default `legacy`),
    and `moq export hls` packages compatible broadcasts (with declared
    `sync.interval`) into classic or low-latency HLS on demand.
- `src/pages/boy.mdx` (line 20):
  - Replace `[moq-boy](https://docs.rs/moq-boy/)` (`rs/moq-boy/Cargo.toml` sets
    `publish = false`, so it is not published on crates.io/docs.rs) with
    `https://github.com/moq-dev/moq/tree/main/rs/moq-boy` (or
    `https://doc.moq.dev/bin/demo`). Leave the `moq-lite` crate link and
    `js/moq-boy` web link to
    [carla-boy-anarchy](/quest/m2/carla-boy-anarchy.md) if it has not landed yet.
- `src/pages/demo.mdx` (lines 121–123 and 147–149):
  - In `moq-cli` 0.22 (`doc/bin/cli/export.md`, `rs/moq-cli/src/args.rs:1386–1388`),
    `export fmp4` without `--max-delay` reads from the oldest retained group
    (up to 30 s behind live) rather than joining live.
  - Add `--max-delay 500ms` to both `moq --connect ... --broadcast ... export fmp4 | ffplay -`
    live playback examples (or align with `export ts` / `moq play` if
    [update-demo-and-embed-recipes](/quest/m1/update-demo-and-embed-recipes.md)
    lands first).
- Verify the rendered HTML and `.md` twins and run `just ci`.

## Related

- [Fix broken hero snippet, 404 doc links, and stale feature claims](/quest/m1/fix-broken-links-and-claims.md) - owns the 404 doc links, hero `<moq-watch>` snippet, Dart removal, and `/watch`/`/publish`/`/contribution` claim fixes
- [Update /demo, /watch, and /publish recipes to 0.22](/quest/m1/update-demo-and-embed-recipes.md) - refreshes `/demo` install, FFmpeg, GStreamer, and web-component recipes
- [Decide /huh E2EE toggle and add errata notes to /blog/rind and /blog/update-022](/quest/m1/post-release-errata-and-huh-e2ee.md) - settles whether to keep or remove `/huh` Section 4's interactive E2EE toggle
- [Bump moq submodule for CARLA and MoQ Boy anarchy players](/quest/m2/carla-boy-anarchy.md) - updates the remaining `/boy` and `/carla` source links and player migration
- [Verify doc links, web-component snippets, and recipes in CI](/quest/m2/mechanize-doc-link-and-snippet-checks.md) - prevents these drifts from recurring
