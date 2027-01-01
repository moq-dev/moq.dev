# [XS] Try /fleet on moq.dev and announce it after release

## Goal

The maintainer has tried the live `/fleet` demo on `https://moq.dev/fleet` across desktop and mobile after it reaches `release`, confirmed `/carla` redirects to `/fleet`, and decided whether and where to announce the launch (deleting this quest once done).

Non-goals: editing `/fleet` code, merging or pushing to `release`, or inventing marketing copy or announcements.

## Plan

[#497](https://github.com/moq-dev/moq.dev/pull/497) cuts `/carla` over to `/fleet` and adds `301` redirects in `public/_redirects` for `/carla`, `/carla/`, `/carla.md`, and `/og/page/carla.png` to their `/fleet` equivalents. It is currently held in draft waiting on four `moq-dev/demos` Fleet polish quests (`fleet-remove-estop`, `fleet-physics-collision-and-autonomy`, `fleet-visual-overhaul`, `fleet-minimap-and-ui-redesign`) and `@moq/demo-fleet >= 0.2.0` per [#455](https://github.com/moq-dev/moq.dev/issues/455) / [moq-dev/demos#141](https://github.com/moq-dev/demos/issues/141).

Staging (`new.moq.dev`, backed by `cdn.kixel.wtf` where `/announced/demo` is empty) only renders the offline state, so live testing requires production `moq.dev` (`cdn.kixel.ai`, where `/announced/demo` carries `fleet/status` and 16 `fleet/*` agents) after `#497` merges to `main` and reaches `release`.

Announcement copy is the maintainer's to write. Once the live `/fleet` check and any announcement are done, delete `quest/m2/fleet-promote.md` in a cleanup PR on `main`.

## Required

- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - replaces /carla with /fleet and adds /carla 301 redirects on main

## Waiting

- moq.dev: PR #497 has reached production release on https://moq.dev/fleet and the /carla redirects are live. Check: `curl -fsSI https://moq.dev/fleet/` returns HTTP 200 and `curl -fsSI https://moq.dev/carla`, `/carla/`, `/carla.md`, and `/og/page/carla.png` each return HTTP 301 to their `/fleet` equivalents.
- Maintainer (action): once https://moq.dev/fleet is live on release, try https://moq.dev/fleet on desktop and a phone (agents load, camera streams play, control lease claim/release works), confirm https://moq.dev/carla redirects to /fleet, and decide whether and where to announce it; delete this quest once done.

## Closes

- [#499](https://github.com/moq-dev/moq.dev/issues/499)

## Related

- [#497](https://github.com/moq-dev/moq.dev/pull/497) - CARLA-to-Fleet cutover PR (currently in draft waiting on upstream Fleet polish)
- [#455](https://github.com/moq-dev/moq.dev/issues/455) - upstream Fleet cutover tracking issue and polish hold
- [/quest/m2/release-2027-post.md](/quest/m2/release-2027-post.md) - separate pending release cutover for /blog/2027 (do not couple Fleet promotion to it)
