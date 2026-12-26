# [S] Update /demo, /watch, and /publish recipes to 0.22

## Goal

`/demo`, `/watch`, and `/publish` (and their `.md` twins) give humans and coding
agents working, current 0.22 copy-paste recipes for installing and running `moq`,
publishing/playing with FFmpeg and GStreamer, embedding `<moq-watch>` and
`<moq-publish>` web components directly, and constructing `moq.watch`/`moq.pub`
URLs, with zero external `moq.pro` asset hotlinks.

Non-goals: writing new marketing taglines (keep copy factual per `AGENTS.md`)
or modifying `@moq/*` library behavior locally.

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ refresh the copy-paste
terminal and embed recipes across `/demo`, `/watch`, and `/publish` to match
current `doc.moq.dev` (`0.22`) while keeping the existing `<iframe>` embeds
alongside the web-component snippets (rejected: dropping the `<iframe>` embeds,
which remain useful for zero-code embeds; replacing `/demo` recipes with links
only, which hurts agent copy-paste ergonomics).

Steps:

- `src/pages/demo.mdx`:
  - Replace external `https://moq.pro/icons/{box,rocket,puzzle}.svg` image URLs
    with local assets under `public/drawn/` (`icon-rocket.svg`,
    `icon-puzzle.svg`, and a local icon for CLI so `/demo` has no cross-origin
    icon dependency when `moq.pro` migrates to `kixel.ai`).
  - Under `## CLI`, lead with the one-line installer
    `curl -fsSL https://moq.sh | sh` and link
    `https://doc.moq.dev/setup/install` for `brew`, `cargo`, `apt`, `dnf`,
    `winget`, and Docker instead of pushing Linux/Windows users straight to
    `cargo install moq-cli`.
  - Show zero-FFmpeg native `moq play` and `moq import capture` alongside the
    `export fmp4 | ffplay -` pipe, matching `doc/bin/cli.md`, and add
    `--max-delay 500ms` to the `moq --connect ... --broadcast ... export fmp4 | ffplay -`
    live playback examples (lines 121–123 and 147–149) so `moq-cli` 0.22 joins
    live instead of replaying up to 30 s of retained history.
  - Under `## FFmpeg`, keep the test-pattern publish snippet verified against
    `moq-cli` 0.22 (adding `import ts` as a low-friction remux alternative and
    noting the shorter `https://moq.watch/anon/YOUR_NAME.hang` watch URL
    alongside `/watch?project=anon&name=YOUR_NAME.hang`).
  - Under `## GStreamer`, pin the Nix shell examples to
    `github:moq-dev/moq/release#moq-gst` (matching `doc/bin/gstreamer.md` rather
    than unstable `main`), add the
    `video/x-h264,stream-format=byte-stream,alignment=au` caps filter after
    `h264parse` in the publish pipeline, and note `apt`/`dnf`/`brew` installs.
  - Under `## Next Steps`, add a link to `https://doc.moq.dev/bin/inspect`
    (`moq announced`, `moq fetch`, and plain `curl` relay inspection).
- `src/pages/watch.mdx` and `src/pages/publish.mdx`:
  - Under `## Embed it`, add a copy-pasteable web-component snippet using
    `https://esm.sh/@moq/watch/element` (`<moq-watch url="..." name="..."><canvas></canvas></moq-watch>`)
    and `https://esm.sh/@moq/publish/element` + `https://esm.sh/@moq/publish/ui`
    (`<moq-publish-ui><moq-publish url="..." name="..."><video muted autoplay playsinline></video></moq-publish></moq-publish-ui>`,
    omitting `source="camera"` so embeds let the visitor pick a source via
    `<moq-publish-ui>` rather than prompting on load, and keeping `playsinline`
    for iOS Safari)
    beside the existing `<iframe>` snippet, plus a concise summary of the
    `moq.watch/<project>/<broadcast>` and `?relay=` / `?jwt=` query parameters.
    Do not advertise `?cloudflare=draft-16` (0.22 `@moq/net` dropped drafts
    14–17 and speaks drafts 18, 20, and 22); document `?cloudflare=<label>` only
    if verifying a live Cloudflare draft label that the player negotiates, and
    refresh the stale `?cloudflare=draft-16` example in `README.md` and
    `sites/watch/src/main.ts` in the same PR.
- Verify every CLI flag against `moq --help` (or `doc/bin/cli.md`) and run
  `just ci`, checking the generated `dist/demo.md`, `dist/watch.md`, and
  `dist/publish.md` contain clean fenced recipes.

## Related

- [Fix broken hero snippet, 404 doc links, and stale feature claims](/quest/m1/fix-broken-links-and-claims.md) - fixes stale claims and canonical doc links on `/watch` and `/publish`
- [Point live links and API from moq.pro to kixel.ai](/quest/m2/live-kixel-ai.md) - removes remaining `moq.pro` runtime references
