# [S] OG freshness check covers the shared renderer and assets

## Goal

`check-og.test.ts` fails when any input that shapes a committed OG card
changes, including `tools/cards/render.ts`, the fonts and logo it embeds, and
the page `description` a card's `sub` copies, not only the card's own fields
and art.

## Plan

Found re-reviewing [#297](https://github.com/moq-dev/moq.dev/pull/297):
`fingerprint()` in `tools/cards/og.ts` hashes `JSON.stringify(card)` plus
`card.art`/`card.blogCover`, so a restyle in `render.ts` or a new font passes
the check while every committed PNG stays old. `tools/cards/README.md` claims
`bun test` catches stale cards.

- Hash `render.ts` and each shared asset it embeds (fonts, wordmark) into one
  renderer digest, and fold it into every card's fingerprint.
- Re-run `just og` once to re-lock; expect every PNG's lock entry to change and
  check the rendered PNGs did not visibly change.
- Make a broken variant (edit a style in `render.ts`) fail the test before
  landing.
