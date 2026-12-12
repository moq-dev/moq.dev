# [XS] Meme clips follow the motion toggle

## Goal

A `<Meme>` clip holds still while the site's motion toggle is off and plays again when it is turned back on,
like every other loop on the site. Turning the clip's sound on still plays it.

## Plan

Found by the code audit in [#360](https://github.com/moq-dev/moq.dev/pull/360). `src/lib/motion.ts` is "one
switch for every looping animation on the site", but `src/components/meme.astro` reads only
`prefers-reduced-motion`, so a visitor who pressed "Pause motion" still gets autoplaying loops in the two posts
that use it (`rind.mdx`, `webrtc-is-still-the-problem.mdx`).

- Replace the script's own `still()` with `isStill()` from `@/lib/motion`.
- Drive play and pause through `whileLive(button, ...)`, which already covers offscreen, a hidden tab, the
  toggle, and the OS setting changing mid-visit. Keep the rule that an unmuted clip plays even when motion is off,
  and that scrolling away mutes it.
- Verify in a browser: toggle motion with a clip on screen, with sound off and on, and with the OS setting set to
  reduce motion.
