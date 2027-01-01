# [XS] Drop temporary upstream-bug workarounds from scripts/smoke.ts

## Goal

`scripts/smoke.ts` enforces strict browser smoke invariants with zero upstream-bug shims. The animation-frame exemption for the voice cat is already gone; what remains:

- The `window.addEventListener("unload", ...)` suppression monkey-patch in `stateScript` is deleted, and Chromium reports zero Permissions Policy console errors from `@moq/*`.

Non-goals: modifying `demos/voice/src/cat.ts` or `@moq/net` inside this repository, or changing other smoke assertions.

## Plan

Decided 2026-12-30 (audit `/quest-plan`): ✅ keep upstream fixes in `moq-dev/demos` and `moq-dev/moq` and delete both `scripts/smoke.ts` workarounds in one tiny cleanup PR once both upstream fixes are consumable here (rejected: leaving permanent shims in `scripts/smoke.ts`; patching upstream code locally).

Decided 2027-01-01 (agent): ✅ drop the voice cat exemption first, with the `demos` bump that carries its fix, because the old allowance makes the smoke time out on that version, and `@moq/net` 0.22.4 is not on npm yet.

Steps:

1. Update `bun.lock` so `@moq/net` resolves to `>= 0.22.4` (which removed `unload` in [moq-dev/moq#14737](https://github.com/moq-dev/moq/pull/14737)), keeping single-version `@moq/*` resolution in `src/lib/package-versions.test.ts`.
2. In `scripts/smoke.ts`, delete the `window.addEventListener` `"unload"` filter in `stateScript`.
3. Run `just ci` cleanly to verify all Chromium smoke checks pass with zero console errors.

## Waiting

- moq-dev/moq: `@moq/net >= 0.22.4` (including [moq-dev/moq#14737](https://github.com/moq-dev/moq/pull/14737)) is published to npm. Check: `bun info @moq/net version` reports `0.22.4` or newer.

## Related

- [/quest/m2/drop-demos-submodule.md](/quest/m2/drop-demos-submodule.md) - consumes `@moq/demo-voice` from npm instead of the `demos` submodule
