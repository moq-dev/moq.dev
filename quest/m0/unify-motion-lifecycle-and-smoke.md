# [S] Fix motion-toggle bypass and rAF leaks in blog diagrams and tighten browser smoke

## Goal

Every interactive diagram and media clip on `moq.dev` obeys the site's unified motion toggle (`src/lib/motion.ts`) and stops animating when paused, hidden, or scrolled offscreen, with browser smoke and unit tests proving zero leaked animation frames and zero unprompted media capture across all pages:

- `src/components/voice/diagram.tsx` stops burning perpetual `requestAnimationFrame` loops when paused/offscreen, obeys `isStill()` / `whileLive()` for auto-play and global motion pauses (allowing an explicit Play click on one diagram to run while onscreen and tab-visible until paused, scrolled offscreen, or cleared by a global `motion` toggle), clamps resume `dt`, fixes mouse click-seek clamping/pause parity with keyboard seeking, and emits `<figcaption class="sr-only">` + `data-md-ignore` on its interactive legend/controls (matching `src/components/huh/ui.tsx`) so `/blog/webrtc-is-still-the-problem.md` keeps diagram descriptions without leaking swatch labels.
- `src/components/rind/chart.tsx`, `quic.tsx`, `build.tsx`, and `runtimes.tsx` replace their separate `reduced()` / `frames()` helpers with `@/lib/motion` (`isStill()` / `whileLive()`), so `<Quic>` stops its `requestAnimationFrame` loop when scrolled offscreen, hidden, or paused via `.still`, and `<Build>` / `<Runtimes>` honor both `.still` and `.moving` (with `<Build>`'s explicit "Race again" button still able to replay once onscreen until a global `motion` pause cancels it). `<Quic>` sizes its canvases with `ResizeObserver` instead of `window.resize`.
- `src/components/huh/cat.astro` and `src/components/meme.astro` guard async `video.play()` races (`if (talking === cat)` before setting `aria-pressed="true"`, and catching rejected `video.play()` calls).
- `scripts/smoke.ts` verifies:
  - `/blog/rind` (with `<Quic>` scrolled into view) reaches `paused.frames === 0` and `paused.videos === 0` when motion is paused.
  - `/blog/webrtc-is-still-the-problem` stops all 6 voice diagram rAF loops when motion is paused (allowing at most the 1 `<moq-voice>` / `<moq-cat>` frame until [/quest/m2/drop-smoke-workarounds.md](/quest/m2/drop-smoke-workarounds.md) removes it).
  - All 6 use-case pages (adding `/distribution`, `/contribution`, `/interactive`, `/conferencing` to `PAGES` and `NO_TRANSPORT_PAGES`) pass layout, console, and zero-transport checks.
  - Zero `getUserMedia` / `getDisplayMedia` calls occur before user action on **every** smoke-tested page, not only `moq-voice` and `/publish`.
- `src/lib/motion.test.ts` unit-tests `isStill()`, `setStill()`, and `whileLive()` state transitions and cleanup.

Non-goals: editing frozen blog post prose in `src/pages/blog/*.mdx`, modifying `demos/voice/src/cat.ts` here (tracked upstream in `moq-dev/demos#126`), or removing the temporary `<moq-cat>` / `unload` shims in `scripts/smoke.ts` ahead of [/quest/m2/drop-smoke-workarounds.md](/quest/m2/drop-smoke-workarounds.md).

## Plan

Decided 2026-12-31 (audit `/quest-plan`, Orchestrator): ✅ unify `voice/diagram.tsx` and `rind/*` onto `@/lib/motion`'s `whileLive()` / `isStill()` (deleting the duplicate `reduced()` / `frames()` helpers in `rind/chart.tsx` and the perpetual rAF loop in `voice/diagram.tsx`) and lock the behavior down in `scripts/smoke.ts` + `src/lib/motion.test.ts` (rejected: patching `reduced()` with an ad-hoc `.still` check while keeping three separate animation loops; leaving blog interactive diagrams outside `scripts/smoke.ts`'s rAF gate).

Steps:

1. **Unify `src/components/voice/diagram.tsx` onto `@/lib/motion`**:
   - Replace the mount-only `matchMedia("(prefers-reduced-motion: reduce)")` check (`diagram.tsx:88`) and unconditional `requestAnimationFrame(tick)` loop (`diagram.tsx:96-104`) with a lifecycle backed by `@/lib/motion` so zero rAF callbacks are scheduled whenever the diagram is paused, offscreen, or the tab is hidden:
     - Auto-play obeys `whileLive()` (on initial mount when `isStill()` is true, zero rAF runs and the diagram parks at `t = end`).
     - An explicit click on the diagram's Play button sets a local manual-play override that runs while the diagram is onscreen and the tab is visible (matching how `meme.astro` allows explicit clicks to play under reduced motion), and any global `motion` event transitioning to `isStill()`, Pause click, or scroll offscreen clears the override and cancels the rAF immediately.
   - Clamp `dt` (e.g. `Math.min(0.1, dt)`) so resuming after pause or tab switch never jumps past `end + HOLD`.
   - Make mouse `seek` (`diagram.tsx:144-147`) pause playback and clamp `at` into `[0, end]` just like keyboard `key()` (`diagram.tsx:128-140`).
   - Add `<figcaption class="sr-only">{props.label}</figcaption>` and wrap the interactive slider/SVG/legend controls in `data-md-ignore` (keeping the visible title/subtitle heading readable) so `src/lib/markdown.ts` preserves the diagram summary and drops legend swatch noise.
2. **Unify `src/components/rind/` onto `@/lib/motion` and fix `<Quic>`'s infinite rAF**:
   - Delete `reduced()` (`rind/chart.tsx:72`) and replace `frames()` (`rind/chart.tsx:89-98`) with `isStill()` and `whileLive()` from `@/lib/motion` (or a small `whileLive`-backed helper).
   - Update `src/components/rind/quic.tsx` so its bounce animation only runs while `whileLive()` is active (after first reaching midscreen, or pausing immediately whenever offscreen, hidden, or `isStill()`), retaining `elapsed` across pauses without jumping. Replace `window.addEventListener("resize", size)` with `ResizeObserver`, rounding pixel sizes and guarding zero width/height.
   - Update `src/components/rind/build.tsx` and `src/components/rind/runtimes.tsx` to check `isStill()` (and cancel an active build race if `.still` is toggled mid-race, snapping to the completed state).
3. **Fix async media play races**:
   - In `src/components/huh/cat.astro:38`, check `if (talking === cat)` after `await clip.play()` before setting `aria-pressed="true"` so a rapid stop or switch to another cat never hides the wrong SVG.
   - In `src/components/meme.astro:48`, handle `video.play()` rejection so interrupted playback does not throw an unhandled rejection.
4. **Add `src/lib/motion.test.ts` and extend `scripts/smoke.ts`**:
   - Write `src/lib/motion.test.ts` covering `.still`, `.moving`, OS `prefers-reduced-motion`, `localStorage` fallback when storage throws, and `whileLive()` visibility/intersection/motion/cleanup invariants (including ignoring queued observer entries after cleanup).
   - Extend `src/lib/invariants.test.ts` with a mechanical guard refusing `prefers-reduced-motion` in `src/**/*.{ts,tsx}` outside `src/lib/motion.ts` and `requestAnimationFrame` in `src/components/` files that do not import `@/lib/motion`, so future diagrams cannot bypass the unified motion toggle.
   - In `scripts/smoke.ts`:
     - Add `/distribution`, `/contribution`, `/interactive`, and `/conferencing` to `PAGES` and `NO_TRANSPORT_PAGES`.
     - Assert `window.__moqSmoke.media.length === 0` on **every** page before user interaction.
     - On `/blog/rind`, scroll the `<Quic>` canvas figure into view as well as `button.meme video`, confirm both run when motion is on, toggle motion off, and assert `paused.still && paused.frames === 0 && paused.videos === 0`.
     - On `/blog/webrtc-is-still-the-problem`, scroll a voice diagram into view, confirm active frames, toggle motion off, and assert `paused.still && paused.frames <= 1` (the temporary `<moq-voice>`/`<moq-cat>` allowance matching `/`; update `quest/m2/drop-smoke-workarounds.md` if needed so its later cleanup drops that allowance too).
5. **Verify**: run `just ci` (including live/staging `check-pages.ts` Markdown checks and headless Chromium `just _smoke`) and inspect `/blog/rind` and `/blog/webrtc-is-still-the-problem` in `NO_OPEN=1 just dev --port 0`.

## Related

- [/quest/m2/drop-smoke-workarounds.md](/quest/m2/drop-smoke-workarounds.md) - removes the remaining `<moq-cat>` `paused.frames <= 1` smoke exemption once `moq-dev/demos#126` lands
