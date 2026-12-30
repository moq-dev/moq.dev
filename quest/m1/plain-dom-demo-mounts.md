# [S] Replace SolidJS wrapper islands on /boy, /carla, and /watch with plain DOM

## Goal

`src/components/boy.astro`, `src/components/carla.astro`,
`src/components/watch.astro`, and `src/components/watch-embed.astro` mount
their custom elements and iframes with plain Astro HTML + `<script>` modules—no
`client:only="solid-js"` wrappers and deleting `src/components/boy.tsx`,
`src/components/carla.tsx`, `src/components/watch.tsx`, and
`src/components/watch-embed.tsx`—matching `/publish` (`src/components/publish.astro`)
and `/quest/m1/bump-demos-submodule.md`'s `<moq-voice>` / `<moq-cat>` cleanup.

Non-goals: touching stateful interactive SolidJS diagrams (`/huh`, `/blog/rind`,
`/blog/webrtc-is-still-the-problem`), changing `@moq/demo-boy` or
`@moq/demo-carla` internals (those live in `moq-dev/demos`), or migrating
`/voice` / `<Cat>` (already tracked in
[/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md)).

## Plan

Decided 2026-12-29 (maintainer): ✅ convert `/boy`, `/carla`, and `/watch`
wrappers from SolidJS islands to plain Astro + `<script>` custom elements
(rejected: keeping SolidJS runtime hydration on thin custom-element/iframe
mounts).

Steps:

- **`/boy` (`src/components/boy.astro`) and `/carla` (`src/components/carla.astro`)**:
  - Render the observed `url` attribute directly in Astro markup
    (`url={new URL("/demo", import.meta.env.PUBLIC_RELAY_URL).href}` on
    `<moq-boy url={...} prefix-game="boy" prefix-viewer="viewer/boy">` and
    `<moq-carla url={...}>`) beside `<moq-watch-support show="error">`. Do not
    assign `el.url` before the custom-element import resolves: `url` is a
    prototype accessor in `demos/boy/web/src/element.ts` and
    `demos/carla/web/src/element.ts`, so an early own-property write shadows
    the setter and leaves the player disconnected.
  - In each component's client `<script>`, call `assets("/assets/")` from
    `@moq/watch`, then import `@moq/demo-boy/element` / `@moq/demo-carla/element`
    and `@moq/watch/support/element` so `attributeChangedCallback` runs cleanly
    on upgrade.
  - Delete `src/components/boy.tsx` and `src/components/carla.tsx`.
- **`/watch` (`src/components/watch.astro` and `src/components/watch-embed.astro`)**:
  - Keep the missing-parameter `<p role="alert">` fallback and generic embed
    `<pre><code>` fallback directly in the static HTML (so built HTML and
    Markdown stay clean with zero hydration flash), and hydrate the live
    `<iframe>`, broadcast heading link, and query-aware embed snippet in a tiny
    plain `<script>` using `watchEmbed()` and `snippet()` from `@/lib/embed`
    plus `@moq/watch/support/element`.
  - Delete `src/components/watch.tsx` and `src/components/watch-embed.tsx`.
- **Delete unused `src/elements.d.ts` and update stale quest references**:
  - Delete `src/elements.d.ts` once `boy.tsx`, `carla.tsx`, and `watch.tsx`
    are removed (it is a single generic SolidJS `prop:*` JSX augmentation with
    no per-element entries, and no remaining `.tsx` file renders custom
    elements; confirm `tsc --noEmit --runExternalCode` stays green).
  - Update component paths in `quest/m2/browser-latency-lab.md` (`carla.tsx` →
    `carla.astro`), `quest/m1/bump-demos-submodule.md` (`boy.tsx`/`carla.tsx` →
    `boy.astro`/`carla.astro`), and `quest/m2/demo-tos-stream.md` (`watch.tsx` →
    `watch.astro`) so later quests do not point at deleted files.
- Verify:
  - Inspect built HTML and `.md` for `/boy`, `/carla`, and `/watch` to confirm
    no SolidJS runtime bundle is shipped to those routes and Markdown output
    stays intact.
  - Check `/boy`, `/carla`, `/watch` (missing params fallback), and
    `/watch?project=demo&name=bbb.hang` (live iframe + copyable embed snippet)
    in `NO_OPEN=1 just dev --port 0` and run `just ci`.

## Related

- [/quest/m1/bump-demos-submodule.md](/quest/m1/bump-demos-submodule.md) - moves `<VoiceDemo>` and `<Cat>` off SolidJS as well
- [/quest/m2/swap-carla-to-fleet.md](/quest/m2/swap-carla-to-fleet.md) - replaces `/carla` with plain-DOM `<moq-fleet>` once live Fleet streams on `cdn.kixel.ai`
- [/quest/m0/harden-embed-and-npm-cleanup.md](/quest/m0/harden-embed-and-npm-cleanup.md) - hardens `watchEmbed()` used by `/watch`
- [/quest/m2/demo-tos-stream.md](/quest/m2/demo-tos-stream.md) - updates `/watch` fallback link when `tos.hang` goes live
