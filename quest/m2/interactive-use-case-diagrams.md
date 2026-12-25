# [S] Embed existing interactive voice and /huh diagrams on use-case pages

## Goal

The use-case pages (`/ai`, `/robotics`, `/distribution`, `/contribution`,
`/conferencing`) let visitors interact directly with the existing SolidJS
simulations already shipped in `moq.dev` (`src/components/voice/*` and
`src/components/huh/*`) instead of showing only static blog images, while
keeping clean Markdown output for coding agents.

Non-goals: building new protocol simulations from scratch, duplicating `/voice`
(already tracked in open PR [moq-dev/moq.dev#348](https://github.com/moq-dev/moq.dev/pull/348)),
or writing new marketing taglines (`AGENTS.md`).

## Plan

Decided 2026-12-25 (maintainer delegated planning): ✅ reuse existing
`src/components/voice/` and `src/components/huh/` components on use-case pages
via an optional interactive figure slot in `src/components/use-case-page.astro`
(rejected: leaving static SVGs/GIFs on use-case pages while interactive
simulations sit only inside blog posts and `/huh`; building separate duplicate
diagrams per use case).

Steps:

- Extend `src/components/use-case-page.astro` with an optional named slot (or
  interactive section band under `How it works`) so a use-case page can render
  live SolidJS components alongside or in place of static `figures` while
  keeping existing pages working cleanly.
- `src/pages/ai.astro`: embed the four existing interactive voice diagrams
  (`SpeechToText` comparing WebRTC vs MoQ, `TextToSpeech` faster-than-real-time
  burst, `Interrupt` track-switch barge-in, and `Budget` per-subscriber latency
  budgets) from `src/components/voice/` (preserving any `/voice` CTA/link from
  PR #348 if already merged).
- `src/pages/robotics.astro`, `src/pages/distribution.astro`,
  `src/pages/contribution.astro`, and `src/pages/conferencing.astro`: embed or
  prominently pair the matching interactive `/huh` diagrams (`Tracks` +
  `MaxAge` on `/robotics` and `/distribution`; `Tracks` on `/contribution`;
  `Discovery` + `Routing` on `/conferencing`) with direct section links back to
  `/huh#<section>` for the full walkthrough.
- Confirm every embedded interactive diagram obeys the site's motion toggle
  (`src/lib/motion.ts`), renders cleanly on mobile and desktop viewports in
  `just dev`, and produces clean `.md` output (no leaked UI prompt chrome or
  duplicate widgets) under `just ci`.

## Related

- [Add HTTP Link discovery, agent-skills index, /llms-full.txt, and clean .md output](/quest/m1/agent-markdown-and-llms-full.md) - strips interactive SVG/UI noise from built Markdown
- [Streamline homepage CTAs, surface /huh simulations, and add a hero mesh legend](/quest/m1/home-clarity-and-huh-spotlight.md) - introduces `/huh` from the homepage
