# [S] Monthly check of AI crawler and agent traffic to moq.dev

## Goal

Each run measures how much AI crawler and agent traffic the `moq.dev` zone gets, and
whether any of it is blocked, then compares against the previous run. A
Cloudflare default or a site change that quietly shuts answer engines out shows
up within a month.

## Plan

Decided 2026-11-28 (maintainer, `/quest-plan`): ✅ baseline plus a monthly
recurring check (rejected: baseline only; an automated alert, which needs new
infrastructure to hold the token).

The first run adds a `just` recipe (with a script under `tools/` if the query
outgrows a recipe) that reads `cloudflare-observability-token` from `bws` and
queries the GraphQL Analytics API for the zone over the last 7 days. The Free
plan keeps only about 8 days of adaptive analytics, and has no referrer
dimensions. It prints:

- requests per bot, matched with `userAgent_like`: GPTBot, OAI-SearchBot,
  ChatGPT-User, ClaudeBot, Claude-User, PerplexityBot, bingbot, Googlebot
- each bot's requests by edge response status, where any 403 or challenge is a
  finding
- requests to `/llms.txt`, `/sitemap.xml`, and `/.well-known/search`, and
  Markdown responses (`.md` paths and `text/markdown` content type)
- the Worker's daily request count, which page views count toward since
  Markdown negotiation runs the Worker first: a cost signal, not a cap, since
  the account is on Workers Paid (its Workers served 1.2M–1.3M requests a day
  from 2026-11-30 to 2026-12-02, over Workers Free's 100k account-wide cap)
- whether Crawler Hints is still on, from
  `GET /zones/{zone}/flags/products/cache/changes` with
  `cloudflare-admin-token`

The `*-User` agents fetch pages while answering a person, so they are the
closest available proxy for citations.

Each run compares its numbers with the previous run's and files a fix quest
for any block or unexplained collapse. If `/.well-known/search` starts
receiving agent requests, it plans a quest to reconsider Cloudflare Search for
Agents (turned down on 2026-11-28; see
[structured data](/quest/m2/structured-data.md)).

Recurrence: the PR that finishes a run re-creates this quest at the same path
(or wherever m2's work has moved), with `Scheduled` one month after that run.
It replaces the baseline below with the run's numbers and checks m2's
`Required` and `Scheduled` first. The recurrence ends when the maintainer
drops AEO tracking, or when an automated alert replaces it.

Baseline, 2026-11-21 to 2026-11-28, measured in the planning session:

| Bot | Requests |
| --- | --- |
| Googlebot | 3,789 |
| OAI-SearchBot | 1,980 |
| bingbot | 1,009 |
| Claude-User | 869 |
| ChatGPT-User | 774 |
| ClaudeBot | 470 |
| PerplexityBot | 267 |
| GPTBot | 233 |

Status codes, path counts, and Crawler Hints weren't measured yet. The first
run records them.

## Related

- [Structured data](/quest/m2/structured-data.md) - JSON-LD whose effect later runs can watch for
- [Crawler Hints](/quest/m2/crawler-hints.md) - the setting each run confirms
