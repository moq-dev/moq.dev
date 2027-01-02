<p align="center">
	<img height="128px" src="https://github.com/moq-dev/moq/blob/main/.github/logo.svg" alt="Media over QUIC">
</p>

Code for [moq.dev](https://moq.dev) — the Media over QUIC blog, use-case pages,
`/huh` explainer, and thin demo mounts. Interactive demos (`@moq/demo-boy`,
`@moq/demo-fleet`, `@moq/demo-voice`) and the standalone
[moq.pub](https://moq.pub) and [moq.watch](https://moq.watch) sites live in
[moq-dev/demos](https://github.com/moq-dev/demos) (`demos` submodule).
[moq-dev/moq](https://github.com/moq-dev/moq) hosts the protocol, libraries,
and reference docs. This site installs the `@moq/*` libraries from npm.

Join the [Discord](https://discord.moq.dev) for updates and discussion.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | Astro static site: pages, blog posts (`src/pages/blog/`), `/huh` diagrams, and thin demo mounts. |
| `worker/` | Cloudflare Worker (`wrangler.jsonc`): `Accept: text/markdown` negotiation, Go vanity imports (`moq.dev/moq`, `moq.dev/moq-ffi`), `POST /voice/token`, 404 fallback, and staging `X-Robots-Tag: noindex`. See [worker/README.md](worker/README.md). |
| `public/` | Static assets, traced SVGs, `_headers`, and `_redirects`. |
| `scripts/` | Build, OG, page/Markdown, Chromium smoke, and deploy verification scripts. |
| `tools/` | Maintainer scripts: [announcement cards](tools/cards/README.md), [hand-drawn art tracing](tools/drawn/README.md), and Cloudflare AI crawler reporting (`just agent-traffic`). |
| `demos/` | Git submodule providing the `@moq/demo-*` workspace packages and their shared UI. |

## Broadcast URLs and relays

- **moq.dev `/watch`** embeds the hosted player and requires both `?project=`
  and `&name=`, for example `/watch?project=demo&name=bbb.hang`. There is no
  implicit project. The public `demo` streams and `anon` sandbox remain
  available.
- **Standalone sites (`moq.pub`, `moq.watch`)** use `/<project>/<broadcast>`,
  for example `https://moq.pub/anon/YOUR_NAME.hang` and
  `https://moq.watch/anon/YOUR_NAME.hang`.
- **Query overrides**: `?relay=<url>` overrides the relay base URL,
  `?cloudflare=<label>` targets `https://<label>.cloudflare.mediaoverquic.com`
  (mutually exclusive with `?relay=`), and `?jwt=<token>` is forwarded to the
  relay. Each site appends `/<project>` to the relay base URL. Never share a
  publish token with viewers.

Media connects directly to the relay — either a local server from
[moq-dev/moq](https://github.com/moq-dev/moq) or a public relay such as
`cdn.kixel.ai`. **moq.dev `/publish`** embeds the hosted publisher. The hosted
sites mint short-lived credentials for private broadcasts (the `try` project)
and generate share links without the publish token.

## Setup

The toolchain (`bun`, Node.js 24, `just`) is pinned in `flake.nix` (Linux
x86-64/ARM64 and Apple Silicon macOS):

```bash
git submodule update --init
nix develop -c just dev
```

With [direnv](https://direnv.net/), `direnv allow` loads the shell
automatically on `cd`. Running `just check` or `just ci` also requires the host
[`quest`](https://github.com/kixel-ai/quest/blob/main/SETUP.md) CLI on `PATH`.
Full `just ci` (`_bun-pin` and `_smoke`, matching the merge queue) requires Nix
on Linux (x86-64/ARM64) or Apple Silicon macOS; Windows hosts are not supported
for full `just ci`.

Without Nix (or on Intel macOS), install `bun` (matching `packageManager` in
`package.json`), Node.js 24, and `just`, then run:

```bash
git submodule update --init
bun i
```

Portable checks (`just test`, `just build`, `bun scripts/check-pages.ts`, and
`just check` with `quest` on `PATH`) run natively without Nix; `just ci` and
`just smoke` require Nix.

The published `@moq/watch` and `@moq/publish` packages include their audio
worklets and the `@moq/libav` fallback. Update the `@moq/*` ranges together
with the `demos` submodule and regenerate `bun.lock`.

## Development

Run `just --list` (or read [`justfile`](justfile)) for all recipes. Common
commands:

- `just dev [args...]` — Astro dev server (pass `NO_OPEN=1 --port 0` to skip
  the browser and pick a free port).
- `just ci` — full local verification gate (lint, types, quest check, tests,
  live build and page checks, Worker runtime/dry-run with a staging `_headers`
  overlay, Chromium smoke, and Bun-pin check; `deploy.yml` and `just deploy`
  build and page-check staging before upload). Requires Nix on Linux
  (x86-64/ARM64) or Apple Silicon macOS. Run before pushing; no CI runs on PRs.
- `just smoke` — live build + deterministic headless Chromium browser smoke
  gate (enters Nix `.#browser` automatically; never dials production relays).
- `just fix` — `bun i` and `biome check --fix`.

Astro renders 1200×675 Open Graph PNGs at `/layout/og.png`, `/og/page/<slug>.png`,
and `/og/blog/<slug>.png` using Takumi and the site's local fonts. Preview them
at those URLs in `just dev`. Add page titles and artwork to `PAGES` in
`src/pages/og/[kind]/[slug].png.ts`. Blog cards use each post's `title` and
`cover` automatically; set `coverFit: contain` to show the entire illustration
beside the title. The build shrinks long titles and fails if they still
overflow.

The repo-root `.env.<mode>` files (`development`, `staging`, `live`) configure
the API, relay, publisher, player, and kixel.ai URLs (`development` and `live` also
configure `/voice`). Development embeds the staging sites by default. To run
the embeds locally, start `demos/sites` and set `PUBLIC_PUBLISH_URL` to
`http://localhost:5174` and `PUBLIC_WATCH_URL` to `http://localhost:5173`.
`PUBLIC_KIXEL_URL` is where the Kixel logo in the 2027 post links. For `/boy` and
`/fleet`, set `PUBLIC_RELAY_URL` to your local relay's URL.

## Worker, `/voice`, and Deploy

Pushing to `main` deploys staging (`new.moq.dev`, `noindex`); pushing to
`release` deploys production (`moq.dev`). Pushes that touch only `paths-ignore`
in `.github/workflows/deploy.yml` skip the deploy. `moq.pub` and `moq.watch`
deploy from [moq-dev/demos](https://github.com/moq-dev/demos).

See [worker/README.md](worker/README.md) for local `/voice` development via
Wrangler, release verification steps, and manual deploy/rollback recipes.

## License

Licensed under either:

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE) or https://www.apache.org/licenses/LICENSE-2.0)
- MIT license ([LICENSE-MIT](LICENSE-MIT) or https://opensource.org/licenses/MIT)
