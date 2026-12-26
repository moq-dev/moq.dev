# [S] Surface /voice relay errors, Safari audio unlock, and contrast fixes

## Goal

Visitors opening `/voice` on UDP/WebSocket-blocked networks, Safari/iOS, or
assistive technology get immediate, actionable relay and call-dial errors instead of
an infinite `"Connecting to relay..."` spinner or a 20-second `"Nobody picked up"`
timeout, can unlock suspended or interrupted Safari audio with one tap, and read
AA-contrast labels.

Non-goals: modifying the voice worker protocol (`worker/voice.ts`), changing the
backing agent, fixing `/lib/js/@moq/*` doc links on `src/pages/voice.mdx` (owned by
`/quest/m1/fix-broken-links-and-claims.md`), or rewriting the page's marketing copy.

## Plan

- **Surface relay connection failures on mount** (`src/components/voice-demo.tsx`):
  - Because `Reload` (`moq/js/net/src/connection/reload.ts`) retries indefinitely by
    default (`timeout: 0`) and sets `el.connection.error` only on auth rejection,
    refused redirect, or an expired retry window, `bindStatus` cannot rely on
    `el.connection.error` alone to detect a blocked or unreachable relay.
  - Watch `el.connection.error` for immediate auth/redirect rejections AND run a
    bounded "never reached `connected`" timer spanning `connecting`/`disconnected`
    retry flaps (cleared as soon as `status === "connected"`). When `cdn.kixel.ai` is
    unreachable or blocked, transition out of `"Connecting to relay..."` into an
    explicit error message with a **Retry** button rather than leaving
    `"Start talking"` permanently disabled.
- **Report call publish/watch dial failures promptly** (`src/components/voice-demo.tsx`):
  - Inside `bindPublish` and `bindWatch`, observe `el.connection.error` for immediate
    auth/redirect rejections AND run a short "never reached `connected`" dial timer
    (shorter than the 20s `PICKUP_TIMEOUT_MS`, spanning `connecting`/`disconnected`
    retry flaps and cancelled once connected).
  - When either call connection is rejected or fails to reach `connected` within that
    dial window, cancel `PICKUP_TIMEOUT_MS` and report the connection/session error
    immediately instead of waiting 20 seconds and showing the misleading
    `"Nobody picked up. Try again in a minute."`.
- **Add an explicit Safari/iOS audio-unlock prompt during live calls** (`src/components/voice-demo.tsx`):
  - Because `start()` awaits `probeMicrophone()`, Turnstile verification, and
    `fetch("/voice/token")` before mounting `<moq-watch>`, Safari/iOS user activation
    can expire before `AudioContext` is constructed (and on iOS a phone call or Siri
    can move a live context into `"interrupted"`), leaving the call marked `"Live"`
    while the agent speaks unheard until another tap.
  - Monitor the `<moq-watch>` audio context (`el.audio.out.context`) and its
    `statechange` events while live, matching `moq/js/hang/src/util/gesture.ts` by
    testing `state !== "running" && state !== "closed"` AND gating on the agent
    having active/enabled audio to play (so an intentionally idled context suspended
    by `moq/js/watch/src/audio/decoder.ts` when no audio rendition is present does
    not trigger a misleading unlock prompt). Render a prominent **"Tap to enable
    audio"** button calling `context.resume()` when both hold.
- **Fix WCAG AA contrast** (`src/components/voice-demo.tsx`, `src/components/voice/transcript.tsx`):
  - Upgrade `text-slate-500` (`#64748b`, 4.32:1 on `bg-slate-950`) to `text-slate-400`
    (`#94a3b8`, >7:1) on the 12px disclaimer/timer in `src/components/voice-demo.tsx`
    and the speaker, interim, and empty-state labels in `src/components/voice/transcript.tsx`.
- **Verify**:
  - Run `just ci`.
  - For the initial connection check, open `/voice` in `just dev` with the
    configured `PUBLIC_VOICE_RELAY_URL` unreachable (`http://localhost:4443` by
    default). Confirm the error appears, restore the relay, and test **Retry**.
  - For calls, follow the README's `/voice` setup with a local relay, voice worker,
    and development build served by Wrangler. Once status shows capacity, block
    only new relay connections for the call, keeping the status stream, Turnstile,
    and `POST /voice/token` available. Confirm the ticket succeeds and the call
    reaches dialing, then expect a connection error before the 20s pickup deadline
    without a later `"Nobody picked up"` message.
  - Restore connectivity and start a live call. Verify the audio-unlock button
    appears for both `"suspended"` and `"interrupted"` states while agent audio is
    active, stays hidden when no agent audio rendition is present, and resumes
    playback on tap.

## Related

- [Try and promote the restored /voice demo](/quest/m2/voice-promote.md) - live end-to-end check on `/voice`
- [Fix broken hero snippet, 404 doc links, and stale feature claims](/quest/m1/fix-broken-links-and-claims.md) - canonicalizes `/lib/js/@moq/*` links across non-blog pages including `src/pages/voice.mdx`
