# [XS] Release the 2027 post to moq.dev

## Goal

Ship `/blog/2027` and the restored live `kixel.ai` site branding to production `moq.dev` via a merge-commit PR from `main` to `release` then confirm the live deploy before deleting this quest.

Non-goals: editing frozen/landed `src/pages/blog/2027.mdx` prose, or merging/pushing to `release` or running manual `just deploy live` without explicit maintainer approval.

## Plan

Decided 2027-01-01 (maintainer): ✅ No kixel.ai embeds: the maintainer removed the globe and the simulator from the post, so the release no longer waits for them. ✅ No migration notes gate: the maintainer chose to delete `doc.kixel.ai/upgrade` instead of publishing a trimmed version.

1. Run pre-release checks on `main`:
   - Confirm `just ci` passes on `main`.
   - Verify `moq.pub` / `moq.watch` per `worker/README.md`: start a private broadcast on `moq.pub`, open its tokenless share link in a separate browser session, and confirm `POST /v1/try/token` and `POST /v1/try/watch` succeed against `api.kixel.ai` / `cdn.kixel.ai` and `moq.watch` plays the broadcast.
   - Verify `main` merges cleanly into `release`.
2. Use the draft release PR, [#505](https://github.com/moq-dev/moq.dev/pull/505). `release` took backports (#481, #502) that conflict with `main` but are all on `main` already, so its branch `release-2027` merges `release` back in with `main`'s side. Before handing it over, merge the latest `main` into that branch, confirm its tree equals `main` (`git diff origin/main release-2027` is empty), remove the stale embed and `doc.kixel.ai/upgrade` waits from `#505`'s body, and add the validation receipts. The maintainer approves the merge; land it as a merge commit, never a squash.
3. After `release`'s `.github/workflows/deploy.yml` finishes (preview smoke -> 100% promotion -> public smoke) and `https://moq.dev/blog/2027` serves the post, open a cleanup PR on `main` deleting `quest/m0/release-2027-post.md` with `Closes #493`.

## Closes

- [#493](https://github.com/moq-dev/moq.dev/issues/493)
