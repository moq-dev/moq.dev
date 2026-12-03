# [XS] isitagentready.com's Markdown check passes on new.moq.dev

## Goal

Once Markdown negotiation is deployed to staging, isitagentready.com's
"Markdown content negotiation" check passes for `https://new.moq.dev`, and the
live Worker answers the way local `wrangler dev` did.

## Plan

After the staging deploy, run the scan on isitagentready.com (driving a
browser if it has no API) and repeat these requests with `curl -sI`:

- `/` and `/blog/` without `Accept`: HTML, `Vary: Accept`
- `/` and `/blog/` with `Accept: text/markdown`: `Content-Type: text/markdown`,
  `Vary: Accept`
- `/blog.md`: `Content-Type: text/markdown`
- `/_astro/does-not-exist.js`: 404 with `Cache-Control: public, max-age=0,
  must-revalidate`, not `immutable`
- `/_astro/<any built file>`: `immutable`, and no `Vary`, since the Worker
  does not run for it

Fix whatever fails in its own PR.
