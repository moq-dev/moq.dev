# Cards and OG images

Renders two kinds of 1200×675 PNG cards with Playwright Chromium:

- **Announcement cards** (`just cards`): 2x social images (2400×1350) for open-source feature posts — one headline, optional subtitle, and optionally a fact grid or syntax-highlighted code block. Written to `tools/cards/out/<slug>.png` (git-ignored). CDN announcements live in `moq.pro`'s copy of this tool.
- **OG cards** (`just og`): 1x ImageMagick-optimized `og:image` PNGs (1200×675) committed to `public/layout/og.png`, `public/og/page/<page>.png`, and `public/og/blog/<slug>.png`.

## Files

| File | Role |
| --- | --- |
| `cards.ts` | `OG_CARDS` (site/page OG cards) and `CARDS` (announcement cards + `OG_CARDS`). The header comment documents the fields and inline markup. |
| `og.ts` | Builds per-blog-post cards from `src/pages/blog/*.mdx` frontmatter and fingerprints each card together with shared renderer assets (`RENDERER_FILES`). |
| `og.lock.json` | Records the input fingerprint and PNG SHA-256 of every committed OG card. |
| `render.ts` | Self-contained HTML/CSS renderer and Playwright screenshot runner. Fails if any card overflows rather than cropping it. |
| `jetbrains-mono-latin.woff2` | Code font for announcement cards. Other fonts (`src/assets/fonts/`), wordmark (`public/home/logo.svg`), mark (`public/layout/favicon.svg`), and icons (`public/drawn/icon-*.svg`, `public/icons/cards/*.svg`) come from the site. |

## Usage

`just cards` and `just og` enter `nix develop .#art` automatically when Playwright or Chromium is not on the environment.

```sh
just cards               # render every card in CARDS at 2x to tools/cards/out/
just cards e2ee          # render specific slug(s)
just cards --html        # also write tools/cards/out/<slug>.html for browser tweaking

just og                  # render and optimize every OG card at 1x into public/ and update og.lock.json
just og og-blog-rind     # render specific OG card slug(s)
```

- Change card styling in `render.ts`, not per card.
- For tile icons, `public/drawn/icon-<name>.svg` takes precedence over `public/icons/cards/<name>.svg`.
- Retire announcement cards from `cards.ts` once posted (git history is the archive).
- `bun test` (`scripts/check-og.test.ts`) fails when any committed OG card is missing, orphaned, wrong-sized, or stale (for example after editing a post title, redrawing a cover, or updating `render.ts` or any file in `RENDERER_FILES`). Rerun `just og` and commit the updated PNGs with `og.lock.json`.
