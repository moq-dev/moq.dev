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

Run `just agent-traffic` (`tools/agent-traffic/report.ts`). It reads
`cloudflare-observability-token` and `cloudflare-moq-dev-crawler-hints` from `bws` and
prints, for the 7 days before today (UTC; pass an end date to shift the
window, which the GraphQL Analytics API keeps for 31 days):

- requests per bot, zone-wide and on moq.dev, doc.moq.dev, and new.moq.dev
- bot errors, 404s included so a deploy that breaks pages shows as a rise,
  and the security actions on bot user agents with their paths (adaptive analytics is sampled, so a rare one can be missed): a
  block on a real page is a finding, a scanner spoofing a bot to probe
  `/wp-config.php` is not
- moq.dev requests to `/llms.txt`, `/sitemap.xml`, and `/robots.txt`,
  requests to `/.well-known/search` by user agent, and `text/markdown`
  responses, served since
  [agent Markdown](https://github.com/moq-dev/moq.dev/pull/322) shipped
- the `moq-dev` Worker's daily requests; the account is on Workers Paid, so
  this is a cost signal, not a cap
- whether Crawler Hints is on

The Crawler Hints token needs only Zone Settings Read on moq.dev. To rotate,
create a second account token with that grant and compare both reports for
the same end date. Keep the old value for rollback while replacing the
Deploy entry. Rerun `just agent-traffic` for that date before revoking the
old token in Cloudflare and removing its rollback copy.

The `*-User` agents fetch pages while answering a person, so they are the
closest available proxy for citations.

Each run compares its numbers with the previous run's below and files a fix
for any block or unexplained collapse. If `/.well-known/search` starts
receiving agent requests (not isitagentready.com's scanner or curl), it plans a
quest to reconsider Cloudflare Search for Agents (turned down on 2026-11-28:
mainstream agents search their own index and then fetch pages rather than call
a site's search, and its Markdown front matter needs a toggle the zone's Free
plan lacks).

Recurrence: the PR that finishes a run re-creates this quest at the same path
(or wherever m2's work has moved), with `Scheduled` one month after that run.
It replaces the previous run below with the run's numbers and checks m2's
`Required` and `Scheduled` first. The recurrence ends when the maintainer
drops AEO tracking, or when an automated alert replaces it.

Previous run, 2026-11-26 to 2026-12-03 (the 2026-11-28 planning baseline in
parentheses, zone-wide, 2026-11-21 to 2026-11-28, from an earlier query; this
report on that window gives GPTBot 222 and ClaudeBot 448, so their drop is
not a measurement change):

| Bot | Zone | moq.dev | doc.moq.dev | new.moq.dev |
| --- | ---: | ---: | ---: | ---: |
| GPTBot | 89 (233) | 17 | 70 | 0 |
| OAI-SearchBot | 1,584 (1,980) | 104 | 1,324 | 11 |
| ChatGPT-User | 472 (774) | 130 | 310 | 12 |
| ClaudeBot | 196 (470) | 153 | 43 | 0 |
| Claude-User | 742 (869) | 271 | 467 | 4 |
| PerplexityBot | 182 (267) | 125 | 53 | 0 |
| bingbot | 643 (1,009) | 330 | 289 | 22 |
| Googlebot | 2,717 (3,789) | 1,456 | 864 | 341 |

- No blocks on real pages observed: the only bot 403s were `firewallManaged` blocks of
  `/wp-config.php` probes under spoofed ChatGPT-User and Googlebot agents.
- GPTBot and ClaudeBot fell by more than half, mostly on doc.moq.dev and
  new.moq.dev, with no errors behind it; training crawls are bursty, so the
  next run checks whether the drop holds.
- moq.dev paths: `/llms.txt` 29 (200), `/sitemap.xml` 242 (200) + 84 (304),
  `/robots.txt` 1,534, `/.well-known/search` 7 (404, all from
  isitagentready.com's scanner or curl).
- `text/markdown` responses: 0. Worker: 1,520 to 6,085 requests a day.
- Crawler Hints: off (the Crawler Hints quest was turning
  it on at the time).
- Googlebot crawls staging (new.moq.dev) at a quarter of moq.dev's rate:
  [#327](https://github.com/moq-dev/moq.dev/issues/327).

## Scheduled

- 2027-01-03 - one month after the previous run
