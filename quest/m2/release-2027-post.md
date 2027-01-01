# [XS] Release the 2027 post to moq.dev

## Goal

Ship `/blog/2027` and the restored live `kixel.ai` site branding to production `moq.dev` via a merge-commit PR from `main` to `release` once `kixel.ai`'s embeds, `doc.kixel.ai/upgrade`, and PR #487 are verified ready, then confirm live deploy and embeds before deleting this quest.

Non-goals: editing frozen/landed `src/pages/blog/2027.mdx` prose, building `kixel.ai` embeds or `doc.kixel.ai/upgrade` in this repo, or merging/pushing to `release` or running manual `just deploy live` without explicit maintainer approval.

## Plan

1. Run pre-release checks on `main`:
   - Confirm `just ci` passes on `main`.
   - Test `/blog/2027` in headless Chromium against a live build (`just prod live --port 0`, routing `https://moq.dev` to the local server via request interception if `kixel.ai`'s `frame-ancestors` does not allow `http://localhost:*`), verifying both `.kixel-embed` iframes (`https://kixel.ai/embed/globe` and `https://kixel.ai/embed/simulator`) gain `.live` (replacing the still fallbacks) and obey the motion toggle.
   - Verify `moq.pub` / `moq.watch` per `worker/README.md`: start a private broadcast on `moq.pub`, open its tokenless share link in a separate browser session, and confirm `POST /v1/try/token` and `POST /v1/try/watch` succeed against `api.kixel.ai` / `cdn.kixel.ai` and `moq.watch` plays the broadcast.
   - Verify `main` merges cleanly into `release`.
2. Use the draft release PR, [#505](https://github.com/moq-dev/moq.dev/pull/505). `release` took backports (#481, #502) that conflict with `main` but are all on `main` already, so its branch `release-2027` merges `release` back in with `main`'s side. Before handing it over, merge the latest `main` into that branch, confirm its tree equals `main` (`git diff origin/main release-2027` is empty), and add the validation receipts. The maintainer approves the merge; land it as a merge commit, never a squash.
3. After `release`'s `.github/workflows/deploy.yml` finishes (preview smoke -> 100% promotion -> public smoke) and `https://moq.dev/blog/2027` serves both live embeds, open a cleanup PR on `main` deleting `quest/m2/release-2027-post.md` with `Closes #493`.

## Required

- [/quest/m0/fix-demo-stage-link-and-external-probes.md](/quest/m0/fix-demo-stage-link-and-external-probes.md) - removes the broken `demo.moq.dev/stage` 404 link on `/demo` before release
- [/quest/m0/harden-deploy-pipeline.md](/quest/m0/harden-deploy-pipeline.md) - fixes the 30s deploy-smoke propagation-lag rollback before releasing `#505` to `moq.dev`
- [/quest/m0/harden-2027-post-and-motion-gate.md](/quest/m0/harden-2027-post-and-motion-gate.md) - deletes unused `kixel-ai` assets and adds Chromium smoke coverage for `/blog/2027` before release

## Waiting

- kixel.ai: https://kixel.ai/embed/globe and https://kixel.ai/embed/simulator are live (HTTP 200, CSP `frame-ancestors` allows `https://moq.dev`, no `X-Frame-Options: DENY`) and post `{ kixel: { height } }` so `KixelEmbed` activates `.live` on `/blog/2027`. Check: `curl -fsSI https://kixel.ai/embed/globe` and `curl -fsSI https://kixel.ai/embed/simulator` return HTTP 200 with `frame-ancestors` allowing `https://moq.dev`, and a live-build Chromium check (routing `https://moq.dev` to `just prod live --port 0` if `http://localhost:*` is not in `frame-ancestors`) confirms both `.kixel-embed` elements gain `.live`.
- Maintainer (action): confirm the trimmed `moq.pro` -> `kixel.ai` migration notes are published at https://doc.kixel.ai/upgrade. On 2027-01-01 the live page was far too long and covered a management API that was never released; the trimmed page starts with "Switch over" and has no `/v1` section (HTTP 200 alone cannot confirm it is live).

## Closes

- [#493](https://github.com/moq-dev/moq.dev/issues/493)
