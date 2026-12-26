# [XS] Decide /publish camera autostart and demo support-banner verbosity

## Goal

Apply the maintainer's choices on two demo UX defaults across `moq.dev`: whether
`/publish` prompts for camera/mic access immediately on load, and whether the
embedded demo pages show `<moq-*-support>` banners on partial browser support or only
on blocking errors.

Non-goals: changing `moq.pub` or `moq.watch` error/expiry handling (owned by
`/quest/m2/try-flow-ux-and-fallbacks.md`) or modifying upstream `@moq/*` support
elements.

## Plan

- Once the two `## Waiting` choices below are settled:
  - If the maintainer keeps camera autostart, leave `prop:source="camera"` in
    `src/components/publish.tsx`. If they choose manual start, remove it and
    show the source picker before requesting camera or microphone access. Keep
    the picker available even if token minting waits for a source selection.
  - If the maintainer chooses errors only, switch `<moq-*-support>` from
    `prop:show="always"` to `prop:show="error"` in `src/components/publish.tsx`,
    `src/components/watch.tsx`, `src/components/boy.tsx`, and `src/components/carla.tsx`.
    This hides full and partial support reports while keeping blocking errors visible.
- Run `just ci` and verify `/publish`, `/watch`, `/boy`, and `/carla` in `just dev`.

## Waiting

- Maintainer: `src/components/publish.tsx` currently sets `prop:source="camera"` and
  mints a try token on page load, triggering an unsolicited browser camera/mic
  permission prompt before the user picks Camera, Screen, or File. Wait for the user
  to choose a source before prompting (`(Recommended)`), or keep auto-starting the
  camera on load?
- Maintainer: The yellow partial support banner can mean limited codec support
  on watch, or fallback video capture or no detected hardware encoder on publish.
  WebSocket fallback alone does not trigger it. Which reports should `/publish`,
  `/watch`, `/boy`, and `/carla` show?
  - Errors only (Recommended) - keep blocking errors visible without a banner on working demos.
  - Always - keep the full compatibility report, including codec and capture limitations.

## Related

- [Harden moq.pub, moq.watch, and /publish anonymous flows and fallbacks](/quest/m2/try-flow-ux-and-fallbacks.md) - unblocked flow, expiry, and fallback hardening
