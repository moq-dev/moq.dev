# [S] Home page canvas demos work on touch, keyboard, and Firefox

## Goal

On the home page, touch users are never promised a node drag that scrolls the
page instead, the background demos' actions (inject loss, fail over an
edge) are reachable from the keyboard, and the hand-drawn icons draw in Firefox.

## Plan

Found re-reviewing [#296](https://github.com/moq-dev/moq.dev/pull/296); each
item was checked against `main`:

- Touch drag: nothing under `src/components/fanout` or `src/components/home`
  sets `touch-action`, and `preventDefault()` on `pointerdown` does not stop
  touch panning, so a one-finger drag scrolls the page and fires
  `pointercancel`. Browsers read `touch-action` at contact, and the nodes are
  canvas drawings, so the only hit-testable surface is the whole hero; making
  it `touch-action: none` would stop page scrolling over the hero. Instead,
  start no drag for `pointerType === "touch"` (taps still fail over or publish)
  and drop "drag" from the hint and hover label on coarse pointers.
- Firefox icons: `drawIcon` in `src/components/home/icons.ts` returns early when
  `naturalWidth` is 0, and the loaded SVGs carry only a `viewBox`. Confirm in
  Firefox first (the art shell's Playwright ships only Chromium on Linux). If it
  reproduces, take the aspect ratio from the `viewBox` instead.
- Keyboard: `streams-bg` and `edge-bg` act on pointer events only, inside
  `aria-hidden` containers. Add a native button per action, outside the hidden
  canvas.

Verify each in a real browser on desktop and a mobile viewport.
