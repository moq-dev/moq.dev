# [S] Mechanically verify @moq/* snippets and recipes in just ci

## Goal

`just ci` catches drift between the live copy-paste code snippets on `moq.dev`
(`src/pages/index.astro`, `src/pages/demo.mdx`, `src/pages/watch.mdx`, and
`src/pages/publish.mdx`) and the actual `@moq/*` packages installed in
`package.json` / `node_modules`:

- Every `https://esm.sh/@moq/<pkg>/<subpath>` import in live pages resolves to
  an actual export declared in `node_modules/@moq/<pkg>/package.json`.
- Every custom element tag used in live snippets (`<moq-watch>`,
  `<moq-publish>`, `<moq-publish-ui>`) and its documented attributes (`url`,
  `name`, `source`, etc.) match the installed `@moq/watch` and `@moq/publish`
  definitions.
- Every explicit `@moq/*` / `moq-cli` minor-version pin in live recipes (such as
  `~0.22` in `src/pages/demo.mdx`) matches `package.json`'s installed `@moq/watch`
  / `@moq/publish` minor version (excluding frozen blog posts under
  `src/pages/blog/`).

Non-goals: scanning frozen historical blog posts under `src/pages/blog/`,
scraping `doc.moq.dev` or building upstream Rust binaries during `just ci`, or
validating third-party FFmpeg/GStreamer flags beyond static syntax.

## Plan

Decided 2026-12-29 (maintainer): ✅ add a local, offline snippet-drift check to
`just ci` grounded in the installed `@moq/*` packages so snippet drift like
`#406` and `#409` fails automatically (rejected: relying on manual audits;
scraping cross-repo docs).

Steps:

- **Add `src/lib/snippets.test.ts` (runs inside `bun test` / `just ci`)**:
  - Extract snippet code blocks from live pages (`src/pages/index.astro`,
    `src/pages/demo.mdx`, `src/pages/watch.mdx`, `src/pages/publish.mdx`).
    For `src/pages/index.astro`, where the hero `<moq-watch>` snippet is split
    across syntax-highlighting `<span>` tags and `&lt;`/`&gt;` entities inside
    `<code>...</code>`, strip markup tags and decode HTML entities to recover
    the plain text first. Assert that every listed page yields at least one
    extracted snippet so a parser miss fails loudly instead of passing silently.
  - Extract every `esm.sh/@moq/<pkg>(/<subpath>)?` specifier and verify
    `node_modules/@moq/<pkg>/package.json`'s `exports` declares `./<subpath>`
    (or `.`).
  - Extract every `<moq-* ...>` tag in those snippets, verify its element name
    is registered by the imported `@moq/*` package, and verify each attribute
    name appears in the corresponding element's `observedAttributes` (or
    documented TypeScript/element interface from the installed package).
  - Extract `cargo install moq-cli --version '~X.Y'` and `0.X` installer notes
    in `src/pages/demo.mdx` and assert the `0.X` minor version matches
    `package.json`'s `@moq/watch` minor version so bumping `@moq/*` forces
    updating `demo.mdx` in the same PR.
- Verify:
  - Temporarily break an `esm.sh/@moq/watch/nonexistent` import, rename an
    attribute on `<moq-watch>`, and bump a minor version mismatch in `demo.mdx`
    to confirm `bun test` catches all three, then revert.
  - Run `just ci` cleanly.

## Related

- [/quest/m0/verify-dist-staging-and-worker.md](/quest/m0/verify-dist-staging-and-worker.md) - checks internal links and built Markdown across live pages
- [/quest/m2/demo-tos-stream.md](/quest/m2/demo-tos-stream.md) - updates broadcast names inside these same snippets
