# [S] Obey motion toggle, stop offscreen loops, and fix mobile chart layout

## Goal

The remaining animated components (`Cat`, the voice diagrams on
`/blog/webrtc-is-still-the-problem`, and the `rind` post's charts) obey the site's
Motion Toggle and `prefers-reduced-motion`, stop `requestAnimationFrame` loops when
offscreen or in background tabs, render legibly on 375px mobile screens without
third-party Google Fonts requests, and link directly to `kixel-ai/rind`.

Non-goals: deduplicating the three homepage canvases (`/quest/m2/hero-canvas-loop.md`),
updating `<Meme>` (`/quest/m2/meme-motion-toggle.md`), or editing historical prose in
`src/pages/blog/rind.mdx`.

## Plan

- **Support visibility-only loops alongside `whileLive()`** (`src/lib/motion.ts`):
  - `whileLive()` currently computes `visible && !document.hidden && !isStill()`, so
    it never reports live while `isStill()` is true and sends no offscreen callbacks
    in that state. That prevents explicit user overrides (clicking Play on a diagram
    under reduced motion, or live `/voice` cat lip-sync while motion is paused) from
    pausing when scrolled offscreen or in a hidden tab.
  - Add a visibility-only option on `whileLive()` (or a small shared visibility
    helper in `src/lib/motion.ts`, e.g. `whileVisible(el, run)` / `{ ignoreStill: true }`)
    backed by the same `IntersectionObserver` + `visibilitychange` listener so
    motion-override loops still stop whenever offscreen or hidden.
- **Pause `Cat` offscreen, in hidden tabs, and with the Motion Toggle** (`src/components/voice/cat.tsx`):
  - Replace the unconditional `requestAnimationFrame` loop in `onMount` (which runs
    at 60 fps forever on `/`, `/demo`, `/voice`, and `/blog/webrtc-is-still-the-problem`)
    using `src/lib/motion.ts`: idle animation runs only while `visible && !document.hidden && !isStill()`,
    and live `/voice` audio lip-sync runs only while `visible && !document.hidden`
    (via the visibility-only signal), drawing a clean resting frame and cancelling
    rAF whenever neither condition holds.
- **Fix Motion Toggle, idle rAF burn, and broken Play under reduced motion in `voice/diagram.tsx`** (`src/components/voice/diagram.tsx`):
  - Used by `stt.tsx`, `tts.tsx`, `interrupt.tsx`, and `budget.tsx` on
    `src/pages/blog/webrtc-is-still-the-problem.mdx`.
  - `onMount` currently returns early when `prefers-reduced-motion: reduce` is set
    before starting any loop, so clicking Play (`▶`) flips the button to `❚❚` while
    nothing animates; meanwhile, when motion is allowed, `tick` keeps scheduling
    60 fps frames even while paused, offscreen, or in a background tab, and ignores
    the site's Motion Toggle.
  - Wire `voice/diagram.tsx` to `isStill()` and the visibility-only signal from
    `src/lib/motion.ts`: auto-start only when visible and `!isStill()`, cancel rAF
    whenever paused, offscreen, or hidden, and allow clicking Play to run the loop
    while the diagram is visible and the tab is active (pausing immediately if
    scrolled away or hidden) even when `prefers-reduced-motion` or the Motion Toggle
    is active.
- **Fix `rind` charts motion, third-party font import, mobile layout, and repo links**
  (`src/components/rind/chart.tsx`, `src/components/rind/quic.tsx`,
  `src/components/rind/build.tsx`, `src/components/rind/runtimes.tsx`,
  `src/components/rind/chart.css`, `src/components/rind/tally.tsx`,
  `src/components/rind/data/libraries.json`, `src/components/rind/data/tally.json`):
  - Have `reduced()` in `src/components/rind/chart.tsx` (used by `build.tsx`,
    `runtimes.tsx`, and `quic.tsx`) read `isStill()` from `@/lib/motion` rather than
    only the raw OS media query, and gate `quic.tsx`'s canvas loop through
    `whileLive(figure, ...)` so it stops scheduling frames once scrolled offscreen,
    hidden, or paused via the Motion Toggle.
  - In `build.tsx`, check motion and visibility throughout the build race,
    including **Race again**. Cancel pending frames when the figure goes offscreen,
    the tab is hidden, or motion stops. Show the final times when motion is off.
    Guard the one-shot `midscreen` callback too, since motion can change after mount.
  - Key the `.rind-fig .bar .fill { transition: none; }` rule at the bottom of
    `src/components/rind/chart.css` on the site's motion toggle state as well
    (`:root.still .rind-fig .bar .fill` and `@media (prefers-reduced-motion: reduce) { :root:not(.moving) .rind-fig .bar .fill }`,
    matching the `still` variant in `src/layouts/global.css`) so pausing motion
    actually disables the 1.2s bar transition and pressing Play under OS reduced
    motion restores it.
  - Replace `@import url("https://fonts.googleapis.com/...")` for `Big Shoulders Display`
    in `src/components/rind/chart.css` with a self-hosted `@fontsource` package (or
    the site's self-hosted display stack) so `/blog/rind` makes zero third-party
    Google Fonts requests, matching the rest of `moq.dev`.
  - Add a mobile breakpoint (e.g. `@media (max-width: 520px)`) in
    `src/components/rind/chart.css` so `.bar`, `.race .bar`, and `.lane` stack or
    tighten their fixed `112px`/`150px` label and `96px` value columns instead of
    crushing bar tracks on 375px viewports.
  - Update the redirected `https://github.com/moq-dev/rind/...` component and dataset
    URLs in `src/components/rind/chart.tsx`, `src/components/rind/tally.tsx`,
    `src/components/rind/data/libraries.json`, and
    `src/components/rind/data/tally.json` to `https://github.com/kixel-ai/rind/...`
    (leaving `src/pages/blog/rind.mdx` prose untouched).
- **Verify**:
  - Run `just ci`.
  - Verify in `just dev` on `/`, `/voice`, `/blog/webrtc-is-still-the-problem`, and
    `/blog/rind`:
    - Toggle Motion Pause, scroll past `Cat`, the diagrams on
      `/blog/webrtc-is-still-the-problem`, and the `Quic` canvas, and switch tabs to
      confirm rAF callbacks stop; confirm `Cat` still lip-syncs during an active
      `/voice` call while visible even with Motion Pause on, and stops when scrolled
      offscreen or hidden.
    - With `prefers-reduced-motion: reduce` emulated, click Play on a diagram in
      `/blog/webrtc-is-still-the-problem` and confirm it animates while onscreen,
      stops when scrolled offscreen/hidden, and pauses cleanly on Pause.
    - On `/blog/rind`, pause motion, scroll away, and switch tabs mid-race in
      separate runs. Check that frames stop for both autoplay and **Race again**.
      Verify Motion Pause disables the `.bar .fill` 1.2s transition
      (and pressing Play under OS reduced motion restores it), check 375px width for
      readable bars with no crushed tracks, confirm zero `fonts.googleapis.com`
      requests in DevTools Network, and confirm direct HTTP 200 `kixel-ai/rind` links.

## Related

- [Meme clips follow the motion toggle](/quest/m2/meme-motion-toggle.md) - same Motion Toggle wiring for `<Meme>`
- [The three home page canvases share one frame loop](/quest/m2/hero-canvas-loop.md) - shared `whileLive` canvas loop for homepage animations
