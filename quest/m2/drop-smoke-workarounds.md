# [XS] Drop temporary upstream-bug workarounds from scripts/smoke.ts

## Goal

`scripts/smoke.ts` enforces strict browser smoke invariants with zero upstream-bug shims:

- The `<moq-cat>` `paused.frames <= 1` exemption is deleted, so toggling motion off (`html.still`) requires `paused.frames === 0` across every tested page (including `/` and `/huh`).
- The `window.addEventListener("unload", ...)` suppression monkey-patch in `stateScript` is deleted, and Chromium reports zero Permissions Policy console errors from `@moq/*`.

Non-goals: modifying `demos/voice/src/cat.ts` or `@moq/net` inside this repository, or changing other smoke assertions.

## Plan

Decided 2026-12-30 (audit `/quest-plan`): ✅ keep upstream fixes in `moq-dev/demos` and `moq-dev/moq` and delete both `scripts/smoke.ts` workarounds in one tiny cleanup PR once both upstream fixes are consumable here (rejected: leaving permanent shims in `scripts/smoke.ts`; patching upstream code locally).

Steps:

1. Update the `demos` submodule (or `@moq/demo-voice` npm range if [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) has landed) to include the fix for [moq-dev/demos#126](https://github.com/moq-dev/demos/issues/126), and update `bun.lock` so `@moq/net` resolves to `>= 0.22.4` (which removed `unload` in [moq-dev/moq#14737](https://github.com/moq-dev/moq/pull/14737)), keeping single-version `@moq/*` resolution in `src/lib/package-versions.test.ts`.
2. In `scripts/smoke.ts`:
   - Delete the `window.addEventListener` `"unload"` filter in `stateScript`.
   - Restore the strict `paused.frames !== 0` check (removing the `<moq-cat>` `<= 1` allowance and its comment).
3. Run `just ci` cleanly to verify all Chromium smoke checks pass with zero console errors and zero leaked animation frames.

## Waiting

- moq-dev/demos: [moq-dev/demos#126](https://github.com/moq-dev/demos/issues/126) stops `<moq-cat>`'s `requestAnimationFrame` loop when `still && !tap` and is available on `moq-dev/demos@main` (or published `@moq/demo-voice`). Check: `gh issue view -R moq-dev/demos 126 --json state --jq .state` returns `CLOSED`.
- moq-dev/moq: `@moq/net >= 0.22.4` (including [moq-dev/moq#14737](https://github.com/moq-dev/moq/pull/14737)) is published to npm. Check: `bun info @moq/net version` reports `0.22.4` or newer.

## Related

- [/quest/m0/tighten-ci-and-smoke-gate.md](/quest/m0/tighten-ci-and-smoke-gate.md) - narrows the `<moq-cat>` exemption off `/huh` immediately
- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - consumes `@moq/demo-voice` from npm instead of the `demos` submodule
