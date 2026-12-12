# [XS] Pre-push hook checks the pushed commit, not the working tree

## Goal

`.githooks/pre-push` refuses to approve a push whose commits differ from what
`just ci` checked: a pushed branch tip other than `HEAD`, or a working tree
that is not clean (modified tracked files or non-ignored untracked files). A failing commit can no longer pass because the checkout holds an
uncommitted fix, and pushing another branch is no longer judged by the current
checkout.

## Plan

Found re-reviewing [#314](https://github.com/moq-dev/moq.dev/pull/314) and
[#311](https://github.com/moq-dev/moq.dev/pull/311) (made the hook the only
check before merge): the hook reads `<local-ref> <local-sha>` lines only to skip
deletions, then runs `just ci` on the working tree.

- For each non-deletion line whose remote ref is under `refs/heads/`, fail with
  a clear message when `git rev-parse <local-sha>^{commit}` is not
  `git rev-parse HEAD`; tag pushes carry no new code to check and pass.
- Fail when `git status --porcelain` prints anything: a committed import of an
  untracked module would otherwise build locally and break in a fresh checkout.
  Gitignored scratch such as `.tmp/` is not listed, so it stays usable.
- Confirm `quest start` and `quest` claim pushes still pass, since they push
  from the claiming worktree.
- The hook is deleted once the Kixel Quest merge queue is live
  (`/quest/m2/adopt-moq-infra.md`); skip this quest if that lands first.
