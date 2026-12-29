# Vision

`moq.dev` is the open-source front door to Media over QUIC: where any developer or coding agent sick of WebRTC's black box and HLS's spinner touches something live in five seconds proving one open protocol replaces RTMP, SRT, WebRTC, and HLS/DASH.

`kixel.ai` owns the commercial CDN and CTO pitch. `moq.dev` stays developer-first, vendor-neutral, and slightly unhinged: build first, argue later, grow the standard, and make self-hosting or switching CDNs trivial.

## Bold Bets

- **Absurd live demos, thinly mounted.** Skip `<video>` clones. Build open-source browser toys no serious company would touch upstream in `moq-dev/demos` and mount them cleanly here—anarchy Game Boy (`/boy`), vehicle teleoperation (`/carla`), barge-in Voice AI (`/voice`), and wilder bets like GPU-backed AI world models—making pull-on-demand and sub-second control tactile in one click.
- **Interactive proof without bloating the shell.** Let skeptics poke at the protocol in-browser: `/huh` teaches MoQ through one live mission (badging IETF vs. `moq-lite`), `/lab` mounts the upstream glass-to-glass latency lab over `/try`, and real benchmarks live upstream at `bench.moq.dev` and `moq-dev/moq`'s `bench/`.
- **Sketchbook outlier identity.** Against identical AI-slop SaaS sites, personality is the moat. Treat the hand-drawn Sketchbook direction—cats, traced memes, plain type letting the art lead—as the north star for future redesigns (while keeping the current interactive hero intact until replaced). Keep ambient background art playful and stat-free; save telemetry for dedicated interactive tools and players.
- **Blunt engineering blog.** Write with receipts—real-hardware benchmarks, formal-verification explainers, interactive charts, and honest posts ("You Don't Need It") admitting when HTTP or WebRTC wins. Published posts stay frozen snapshots.
- **First-class for coding agents.** Serve clean Markdown (`Accept: text/markdown`, `.md`, `/llms.txt`, `/llms-full.txt`, `Link` headers, raw tables), link `doc.moq.dev` for adoption blockers (Safari fallback, drafts, DRM), and pair releases with agent changelogs.
- **Sharp, bare-bones utilities.** Link to `moq.pub` and `moq.watch` (which live in `moq-dev/demos`) as the minimal, URL-driven (`/<project>/<broadcast>`, instant `/try`, `?relay=` for any relay) way to test or share a live MoQ stream with zero setup.

## Anti-Goals

- **No scope creep into the thin shell.** Reference docs and the agent skill live at `doc.moq.dev`, benchmarks at `bench.moq.dev` / upstream `bench/`, protocol/player/lab code in `moq-dev/moq`, interactive demos and `moq.pub`/`moq.watch` in `moq-dev/demos`, and package/release-distribution Workers in a dedicated infra repo. Link, redirect, or mount via npm packages and the `demos` submodule—never add new synthetic network simulators, mirrored docs, duplicate benchmark pipelines, or release-distribution Workers here.
- **No over-hardening.** Reject cross-repo doc scrapers, recurring audit quests, and retroactive blog errata.
- **No fake numbers or stolen bandwidth.** Never publish CI-runner benchmarks; never auto-connect streams on `/` or explainer pages (dedicated players like `/watch`, `/boy`, and `/carla` connect on load), and never prompt for camera/mic before a user action.
- **No corporate smoothing.** Never invent marketing taglines or sanitize the site's weirdness.
