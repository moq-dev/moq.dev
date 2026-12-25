# [S] Link moq.dev to doc.moq.dev answers for AI-agent evaluation questions

## Goal

A visitor or AI coding agent reading `moq.dev` finds clear links to the
authoritative `doc.moq.dev` pages covering browser support (including Safari's
WebSocket fallback), wire/version stability, DRM status, and how MoQ compares
with WebRTC and LL-HLS, without duplicating technical docs or shipping
unfinished marketing stubs on `moq.dev`.

Non-goals: writing new marketing taglines, publishing unmeasured latency claims,
or duplicating the full technical comparison table from `doc.moq.dev`.

## Plan

Found by the 2026-12-04 AI agent discovery audit
([moq-dev/moq: agent-discovery-audit](https://github.com/moq-dev/moq/blob/main/quest/0.22.x/agent-discovery-audit.md)):
agents reading only `moq.dev` missed Safari's WebSocket fallback, saw no DRM or
stability statement, and found no comparison with WebRTC and LL-HLS.

Decided 2026-12-11 (maintainer, `/quest-import` of #330): ✅ answer these
evaluation gaps by linking to `doc.moq.dev` once `moq-dev/moq`'s comparison page
lands, instead of committing unfinished stubs to `moq.dev` (rejected: adding
`UNRELEASED` stub pages for maintainer copy; dropping the content gaps
entirely).

Steps:

- Link the authoritative `doc.moq.dev` pages from the relevant places on
  `moq.dev` (such as `src/pages/index.astro`, `src/pages/distribution.astro`,
  and `src/pages/llms.txt.ts`), keeping copy factual and plain per `AGENTS.md`:
  - Browser support and Safari WebSocket fallback:
    `https://doc.moq.dev/lib/js/` and `https://doc.moq.dev/concept/transport`
  - Protocol drafts and wire/version compatibility:
    `https://doc.moq.dev/concept/standard`
  - WebRTC / LL-HLS comparison, latency measurements, and DRM/gaps statement:
    `https://doc.moq.dev/concept/use-case/compare` (live and returning HTTP 200
    along with `/concept/use-case/compare.md`, verified 2026-12-25)
- Confirm any heading or visible copy change follows `AGENTS.md` (no invented
  marketing lines). If the maintainer wants to add extra production references
  or latency numbers on the homepage at that time, ask in the PR.
- Verify with `just ci` and check every new `doc.moq.dev` link (and its `.md`
  twin) returns HTTP 200.

## Closes

- [#330](https://github.com/moq-dev/moq.dev/issues/330)

## Related

- [Streamline homepage CTAs, surface /huh simulations, and add a hero mesh legend](/quest/m1/home-clarity-and-huh-spotlight.md) - streamlines hero CTAs and spotlights `/huh` on the same landing page
- [Add HTTP Link discovery, agent-skills index, /llms-full.txt, and clean .md output](/quest/m1/agent-markdown-and-llms-full.md) - indexes `compare.md` and other canonical `doc.moq.dev` endpoints in `llms.txt`
