# Vision

`moq.dev` is the open-source front door to Media over QUIC: where any developer or coding agent sick of WebRTC's black box and HLS's spinner touches something live in five seconds proving one open protocol replaces RTMP, SRT, WebRTC, and HLS/DASH.

`kixel.ai` owns the commercial CDN and CTO pitch. `moq.dev` stays developer-first, vendor-neutral, and slightly unhinged: build first, argue later, grow the standard, and make self-hosting or switching CDNs trivial.

## Bold Bets

- **Every real-time category proved in one click.** Skip `<video>` clones. Build absurd open-source toys upstream in `moq-dev/demos` (interactive control, teleoperation, barge-in voice AI, world models, conferencing, and hosted `moq.pub`/`moq.watch` utilities) and mount each flagship thinly here so pull-on-demand and sub-second control are undeniable on first load.
- **Interactive protocol proof, real hardware receipts.** Let skeptics poke at MoQ directly in-browser via `/huh` (badging IETF vs. `moq-lite`) and upstream interactive labs, while real hardware benchmarks live upstream at `bench.moq.dev` and `moq-dev/moq`'s `bench/`.
- **Full Sketchbook identity, not half-measures.** Against identical AI-slop SaaS sites, hand-drawn weirdness—cats, traced memes, plain type letting the art lead—is the moat. Rewrite weak pages boldly into that identity instead of preserving legacy dark-SaaS scaffolding. Keep ambient art playful and stat-free; keep telemetry in dedicated tools and players.
- **Blunt engineering blog.** Write with receipts—real-hardware benchmarks, formal-verification explainers, interactive charts, release AI changelogs, and honest posts ("You Don't Need It") admitting when HTTP or WebRTC wins. Published posts stay frozen snapshots.
- **Agent-native by construction.** Serve clean Markdown (`Accept: text/markdown`, `.md`, `/llms.txt`, `/llms-full.txt`, `Link` headers, raw tables, `/blog.json`), link canonical `doc.moq.dev` answers for adoption blockers (Safari fallback, drafts, DRM), and keep copy-paste recipes mechanically verified against current `@moq/*` releases.
- **Continuous, smoke-proven shipping.** Never hoard dozens of commits on staging out of fear. Prove site, Worker, Markdown, link, media-asset, and browser invariants automatically in CI—including independent oracle/property tests on parsers, routers, URL builders, and protocol simulations—and ship through smoke-verified, instantly-reversible Cloudflare Worker versions so `main` reaches `moq.dev` fast with minimal blast radius.
- **Zero-submodule thin shell, ruthlessly pruned.** Delete dead layers, legacy redirects, framework wrapper islands, and duplicate toolchains instead of bolting onto weak foundations. Consume published packages or hosted embeds—no git submodules—with build-time Takumi OG cards and plain DOM custom elements.

## Non-Negotiables

- **Thin shell only.** Fix protocol, player, publisher, lab, demo, doc, benchmark, and release-distribution code upstream (`moq-dev/moq`, `moq-dev/demos`, `moq-dev/bench`, or infra); `moq.dev` only consumes published packages or embeds (existing `worker/vanity.ts` stays here).
- **No fake numbers or stolen bandwidth.** Never publish CI-runner benchmarks or fake benchmark comparisons with synthetic simulators (clearly illustrative explainers like `/huh` are fine). Mechanically enforce that `/` and explainer pages never auto-connect streams (dedicated player mounts connect on load) and never prompt for camera/mic before user action.
- **No corporate slop or manual busywork.** Never invent marketing taglines or sanitize the site's weirdness. Reject recurring manual audit quests, cross-repo doc scrapers, and retroactive blog errata—automate checks or delete them.
