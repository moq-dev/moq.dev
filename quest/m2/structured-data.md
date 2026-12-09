# [S] moq.dev pages carry JSON-LD and dated sitemap entries

## Goal

Answer engines (Google AI Overviews, Bing and Copilot, ChatGPT search) can
attribute and date moq.dev content from markup alone:

- Every page emits a JSON-LD `WebSite` and `Organization` for Media over QUIC.
- Every blog post also emits a `BlogPosting` with headline, description, cover
  image, author, `datePublished`, and `dateModified`.
- `/sitemap.xml` gives each blog post a `<lastmod>`.

No new copy: every value comes from existing frontmatter, props, or
`src/lib/site.ts`.

## Plan

Decided 2026-11-28 (maintainer, `/quest-plan`):

- ✅ An optional `updated:` frontmatter field, falling back to `date:`, feeds
  `dateModified` and `<lastmod>` (rejected: the git commit date, which needs a
  full-history deploy checkout and lets a whitespace commit claim freshness;
  publish date only, which makes edited posts look stale).
- ✅ Cloudflare Search for Agents stays off for now (rejected: turning it on
  as an experiment). moq.dev is about 45 pages, all listed in `/llms.txt`.
  Mainstream agents search their own index and then fetch pages rather than
  call a site's `/.well-known/search`, and its Markdown front matter needs
  Cloudflare's Markdown for Agents toggle, which the zone's Free plan lacks.
  [Agent traffic](/quest/m2/agent-traffic.md) watches for requests to that
  path, which would be the trigger to revisit.

Recommendations:

- Build the JSON-LD in one function beside `src/lib/pages.ts`, render it from
  `src/layouts/global.astro`, and unit-test it in `src/lib/pages.test.ts`
  (valid JSON, required fields present, `dateModified >= datePublished`).
  That test is the breakage signal.
- `author: kixelated` maps to a `Person` whose URL is `homepage` from
  `src/socials.ts` (https://kixel.me), matching the byline link.
- Omit `<lastmod>` on non-blog pages, which have no trustworthy date. Search
  engines ignore `lastmod` values once they find them wrong.
- When a post sets `updated:`, show it next to the publish date, so the visible
  date matches `dateModified`.
- Validate one post and the home page on staging with the Schema.org validator
  and Google's Rich Results Test, and record the results under `## Validation`.
- Leave out SoftwareSourceCode, FAQ, and other types until a page has content
  shaped for them.

## Related

- [Agent traffic](/quest/m2/agent-traffic.md) - measures whether crawlers and agents use the site
