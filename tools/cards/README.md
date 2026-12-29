# Announcement cards

`just cards` uses Playwright Chromium to render 2400×1350 PNGs for open-source
feature posts. It enters `nix develop .#art` automatically when needed. Site
[Open Graph cards](../../README.md#development) are part of the Astro build.

```sh
just cards               # render every card at 2x to tools/cards/out/
just cards e2ee          # render specific slug(s)
just cards --html        # also write tools/cards/out/<slug>.html for browser tweaking
```

- Add announcements to `cards.ts`. Its header documents the fields and inline markup.
- Edit the shared HTML and CSS in `render.ts`. The renderer fails if any card overflows.
- For tile icons, `public/drawn/icon-<name>.svg` takes precedence over `public/icons/cards/<name>.svg`.
- Retire announcement cards from `cards.ts` once posted. Git history is the archive.
