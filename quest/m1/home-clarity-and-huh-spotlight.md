# [S] Streamline homepage CTAs, surface /huh simulations, and add a hero mesh legend

## Goal

A developer landing on `moq.dev` sees a focused hero action funnel instead of
repeating the sticky top nav, understands what the live hero relay mesh
demonstrates via a compact legend, and sees what `/huh` actually contains
without clicking blindly.

Non-goals: writing new marketing taglines (keep the live site's copy per
`AGENTS.md`), adding the `doc.moq.dev` evaluation links for comparison, Safari
fallback, stability, and DRM (owned by
[agent-eval-links](/quest/m1/agent-eval-links.md)), or replacing the hero code
pill with an inline `<moq-watch>` player (owned by
[inline-hero-player](/quest/m2/inline-hero-player.md)).

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ improve first-10-seconds
homepage scannability through layout, a factual `/huh` spotlight, and a hero
mesh legend without inventing marketing copy or overlapping with `#330`'s
evaluation links (rejected: rewriting homepage copy; embedding a second copy of
`doc.moq.dev/concept/use-case/compare` on `/`).

Steps:

- `src/pages/index.astro`:
  - Trim the five hero CTA buttons (`Demos`, `Docs`, `Blog`, `Code`, `Huh?`,
    which duplicate the sticky header directly above) to a clear 3-button
    funnel: `Demos →` (`/demo`), `How it works` (`/huh`), and `Docs`
    (`https://doc.moq.dev`). Keep existing `Blog`, `Code`/GitHub, and `moq.pro`
    links in the header and lower bands.
  - Add a compact, factual callout card (or band item) introducing `/huh` by
    what it actually runs in the browser (interactive simulations of QUIC
    streams, track priority under congestion, GOP resets, on-demand fan-out,
    prefix discovery, mesh routing, timestamp addressing, and per-subscriber max
    age) so visitors do not skip the playful "Huh?" nav link.
- `src/components/fanout/map.astro`:
  - Add a plain one-line interactive hint/legend beside the HUD pills (e.g.,
    `1 uplink → N viewers · click a relay to fail over`) marked `data-md-ignore`
    so canvas chrome stays out of `dist/index.md`, adapting cleanly on narrow
    viewports without colliding with `quest/m2/home-canvas-input.md`'s
    touch/keyboard fixes.
- Verify in `just dev` on desktop and mobile viewports (with motion both on and
  paused) and run `just ci` (keeping `scripts/check-pages.ts`'s standards
  paragraph assertion green).

## Related

- [Link moq.dev to doc.moq.dev answers for AI-agent evaluation questions](/quest/m1/agent-eval-links.md) - links comparison, Safari fallback, and standard/stability docs across the site
- [Home page canvas demos work on touch, keyboard, and Firefox](/quest/m2/home-canvas-input.md) - fixes touch/keyboard interaction on the hero canvas
- [Embed click-to-play moq-watch preview with live latency control and quick-start tabs](/quest/m2/inline-hero-player.md) - adds the inline live player after the 0.22 submodule bump
