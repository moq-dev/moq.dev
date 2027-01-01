# Hand-drawn art and tracing

Hand-drawn illustrations and icons ship as flat-color SVGs traced by `tools/drawn/trace.ts` (`just trace`).

## Tracing workflow

`just trace` enters `nix develop .#art` automatically when `potrace`, `magick`, or `rsvg-convert` is missing.

```sh
just trace public/blog/foo/bar.png                 # writes bar.svg beside the PNG
SIGMA=12 just trace --crop public/drawn/icon-*.svg # smooths and crops SVGs in place
```

- **Inputs**: PNG (writes `<name>.svg` beside it) or SVG (re-renders via `rsvg-convert` and rewrites in place, preserving any `<title>`).
- **`--crop`**: Trims the viewBox to the ink bounding box with small padding (for icons drawn on a loose canvas). Omit to keep the input dimensions so page layout does not shift.
- **`SIGMA`**: Gaussian blur radius in input pixels before thresholding (default `0.75`). Use `SIGMA=12` for ~1600px icon canvases to remove nicks and bumps; much higher starts merging nearby shapes.
- **Palette snapping**: Close colors snap to the site palette (`#fafafa`, `#00be2d`, `#a3a5a8`, `#000000`) within Euclidean RGB distance 30; other inks (including icon green `#4dc515`) keep their flat color, while `#fcfcfc` accents snap to `#fafafa` when run through `trace.ts`.

After tracing a drawn PNG, visually compare the PNG and SVG, then delete the PNG and point references at the SVG. Blog OG cards are rendered from their cover during `astro build`.

## Icon directories and palette

`public/icons/` holds traced SVGs used across `moq.dev`:

| Directory | Used by |
| --- | --- |
| `public/icons/alliance/` | Homepage MoQ Alliance logos |
| `public/icons/cards/` | Announcement card tiles (`tools/cards/render.ts`), homepage library links, and default OG mesh art |
| `public/icons/social/` | Author social links (`src/socials.ts`) |
| `public/icons/use-case/` | Homepage use-case rows, homepage relay map (`src/components/fanout/map.ts`), use-case pages, `/demo`, and page OG cards |

- Use `#4dc515` for main silhouettes and strokes, and `#fcfcfc` for small recognizable accents (lettering, eyes, leaves, controls, signal details). Keep large openings such as screens transparent; simple silhouettes can stay entirely green.
- The homepage feature icons in `public/drawn/icon-*.svg` follow the same palette.
- Ferris keeps his green body and white eye highlights (based on the [CC0 original by Karen Rustad Tölva](https://rustacean.net/)). The IETF and QUIC marks in `public/home/` keep their original colors with white lettering.

## Cross-repo copies

`moq.dev` owns the originals. The homepage library row links eight languages using eight SVGs from `public/icons/cards/`. `moq-dev/moq` currently keeps the seven documentation language icons used by its table in `doc/public/icons/languages/`; C++ remains text-only there until its docs icon is added. `doc.moq.dev` has its own feature icons and player/publisher control icons.
