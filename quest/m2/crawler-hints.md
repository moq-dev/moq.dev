# [XS] The moq.dev zone sends IndexNow pings through Crawler Hints

## Goal

Cloudflare Crawler Hints is on for the `moq.dev` zone, so a changed or new
page reaches Bing's index (which ChatGPT search and Copilot draw on) within
hours instead of waiting for bingbot's next crawl.

## Plan

Decided 2026-11-28 (maintainer, `/quest-plan`): ✅ Crawler Hints only
(rejected: also verifying the site in Bing Webmaster Tools; neither, since
bingbot already crawls about 1,000 requests a week). The maintainer approved
an agent turning it on in that session.

`cloudflare-admin-token` (from `bws`) can read the setting at
`GET /zones/{zone}/flags/products/cache/changes`; an empty result means it is
unset (still so on 2026-12-03). Writing it is not possible with any API token:
`PATCH` and `PUT` there, body `{"feature":"crawlhints_enabled","value":true}`,
return `10405 Method not allowed for this authentication scheme`, so the flag
is dashboard-only (or global API key, which `bws` does not hold). The zone is
shared with doc.moq.dev, which benefits too.
There's no repository change: once the `GET` shows it on, a PR deletes the
quest.

## Waiting

- Maintainer: turn on Crawler Hints in the dashboard (moq.dev zone → Caching →
  Configuration → Crawler Hints). An agent cannot: the API rejects token auth
  for this flag and the agent's Chrome has no Cloudflare session; driving the
  dashboard needs the maintainer's sign-in. Check with the `GET` above
  returning `crawlhints_enabled` true.

## Related

- [Agent traffic](/quest/m2/agent-traffic.md) - each run confirms the setting is still on
