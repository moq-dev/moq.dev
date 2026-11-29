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
`GET /zones/{zone}/flags/products/cache/changes`. On 2026-11-28 it returned an
empty result, meaning the setting is unset. Turn it on with a `PATCH` to the same path,
body `{"feature":"crawlhints_enabled","value":true}`, then confirm with the
`GET`. The zone is shared with doc.moq.dev, which benefits too.
If the token lacks edit permission, add a `Maintainer:` item to toggle it in
the dashboard (Caching → Configuration → Crawler Hints) instead.
There's no repository change, so this finishes with a PR that deletes the quest.

## Related

- [Agent traffic](/quest/m2/agent-traffic.md) - each run confirms the setting is still on
