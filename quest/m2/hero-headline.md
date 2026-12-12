# [XS] Settle the home page hero headline

## Goal

The home page hero headline is one the maintainer chose: either restored to the
live site's "Real-time media and massive scale." or kept as "Real-time latency
and massive scale.".

## Plan

Found re-reviewing [#296](https://github.com/moq-dev/moq.dev/pull/296): the
redesign changed the headline in `src/pages/index.astro` from "Real-time media"
to "Real-time latency" with no recorded maintainer decision, against
AGENTS.md's rule that a redesign keeps the live site's copy. The default social
card still says "Real-time media". Restoring is a one-word edit.

## Waiting

- Maintainer: the home page hero reads "Real-time latency and massive scale."
  since #296's redesign, which changed it from "Real-time media and massive
  scale." without an approval on record (AGENTS.md says a redesign keeps the
  live copy). Which headline should ship?
  - Restore "Real-time media" (Recommended) - matches the rule, the old live site, and the default social card
  - Keep "Real-time latency" - keeps the current copy; delete this quest
