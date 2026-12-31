<p align="center">
	<img height="128px" src="https://github.com/moq-dev/moq/blob/main/.github/logo.svg" alt="Media over QUIC">
</p>

Code for [moq.dev](https://moq.dev) — the Media over QUIC blog, use-case pages,
`/huh` explainer, and thin demo mounts. Interactive demos (`@moq/demo-boy`,
`@moq/demo-carla`, `@moq/demo-voice`) and the standalone
[moq.pub](https://moq.pub) and [moq.watch](https://moq.watch) sites live in
[moq-dev/demos](https://github.com/moq-dev/demos) (`demos` submodule).
[moq-dev/moq](https://github.com/moq-dev/moq) hosts the protocol, libraries,
and reference docs. This site installs the `@moq/*` libraries from npm.

Join the [Discord](https://discord.moq.dev) for updates and discussion.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | Astro static site: pages, blog posts (`src/pages/blog/`), `/huh` diagrams, and thin demo mounts. |
| `worker/` | Cloudflare Worker (`wrangler.jsonc`): `Accept: text/markdown` negotiation, Go vanity imports (`moq.dev/moq`, `moq.dev/moq-ffi`), `POST /voice/token`, 404 fallback, and staging `X-Robots-Tag: noindex`. |
| `public/` | Static assets, traced SVGs, `_headers`, and `_redirects`. |
| `scripts/` | Social-card validation (`check-og.ts`), built HTML, Markdown, asset and redirect checks (`check-pages.ts`), Worker deploy smoke checks (`deploy-smoke.ts`), external post-deploy probes (`check-external-links.ts`), and staging `_headers` generation (`headers.ts`). |
| `tools/` | Maintainer scripts: [announcement cards](tools/cards/README.md), [hand-drawn art tracing](tools/drawn/README.md), and Cloudflare AI crawler reporting (`tools/agent-traffic/report.ts` via `just agent-traffic`). |
| `demos/` | Git submodule providing the `@moq/demo-*` workspace packages and their shared UI. |

## Broadcast URLs and relays

- **moq.dev `/watch`** embeds the hosted player and requires both `?project=`
  and `&name=`, for example `/watch?project=demo&name=bbb.hang`. There is no implicit project. The public
  `demo` streams and `anon` sandbox remain available.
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

The toolchain (`bun`, Node.js 24, `just`) is pinned in `flake.nix`:

```bash
git submodule update --init
nix develop -c just dev
```

The Nix shell supports Linux (x86-64 and ARM64) and Apple Silicon macOS
(the pinned nixpkgs does not support Intel macOS; Intel Macs should use the
manual setup below). With
[direnv](https://direnv.net/), `direnv allow` loads the shell automatically on
`cd`. Coding agents inherit their launching shell, so start them inside it
(for example `nix develop -c claude`). Running `just check` or `just ci` also
requires the host
[`quest`](https://github.com/kixel-ai/quest/blob/main/SETUP.md) CLI on `PATH`.

Without Nix, install `bun` (matching `packageManager` in `package.json`),
Node.js 24, and `just`, then initialize the demos submodule and install:

```bash
git submodule update --init
bun i
```

The published `@moq/watch` and `@moq/publish` packages include their audio
worklets and the `@moq/libav` fallback. Update the `@moq/*` ranges together
with the `demos` submodule and regenerate `bun.lock`. Install and build need
no Nix. The flake pin check in `just ci` and the `.#art` shell used by
`just cards` and `just trace` still use Nix.

## Development

| Command | What it does |
| --- | --- |
| `just dev [args...]` | Forward arguments to Astro dev, e.g. `just dev --port 0 --mode staging`. |
| `just check` | Run Biome lint/format check, TypeScript typecheck, and `quest check`. |
| `just test` | Run the Bun test suite (`bun test`). |
| `just ci` | Install locked dependencies, run lint, typecheck, quest validation, tests and the Bun-pin check, then verify both site builds, the Worker, and the headless Chromium browser smoke gate locally. Run before pushing (no CI runs on PRs). |
| `just smoke` | Build the live `dist/` site and run the deterministic headless Chromium browser smoke gate locally. It uses the pinned Playwright and Chromium from the Nix `.#browser` shell and never connects to production relays. |
| `just build [mode] [out]` | Build Astro (`live` by default, or `staging`), generate and verify OG cards, and write `_headers` in the output directory (default `dist/`). |
| `just prod [mode] [args...]` | Build in `live` mode by default and forward arguments to Astro preview, e.g. `just prod staging --port 0`. |
| `just fix` | Run `bun i` and `biome check --fix`. |
| `just cards` | Render announcement cards into `tools/cards/out/` (uses `nix develop .#art`). |
| `just trace <files...>` | Trace hand-drawn PNG/SVG art into SVGs (uses `nix develop .#art`). |
| `just agent-traffic [YYYY-MM-DD]` | Print 7-day Cloudflare AI crawler and agent traffic for `moq.dev` (reads tokens via `bws`). |

`just ci` builds and checks live in `dist/` alongside the browser smoke gate
while staging builds and checks in `.tmp/dist-staging/`, then runs the shared
Worker checks. It runs `worker/check-dist.mjs` against both builds with the pinned local Wrangler and
dummy voice bindings. The additional Wrangler dry run covers changes to
`worker/`, `wrangler.jsonc`, `demos`, `src/lib/robots.ts`, `src/lib/site.ts`,
or `bun.lock` since the merge base with `origin/main`. If that base is
unavailable, CI compares against `HEAD~1` or always validates in a single-commit
checkout.

Both servers install from the frozen lockfile and open a browser only when
stdout is a terminal and neither `CI` nor `NO_OPEN` is set. Use `NO_OPEN=1` to
skip the browser and `--port 0` to request a free port.

Astro renders 1200×675 Open Graph PNGs at `/layout/og.png`, `/og/page/<slug>.png`,
and `/og/blog/<slug>.png` using Takumi and the site's local fonts. Preview them
at those URLs in `just dev`. Add page titles and artwork to `PAGES` in
`src/pages/og/[kind]/[slug].png.ts`. Blog cards use each post's `title` and
`cover` automatically. Set `coverFit: contain` to show the entire illustration
beside the title. The build shrinks long titles and fails if they still overflow.

The repo-root `.env.<mode>` files (`development`, `staging`, `live`) configure
the API, relay, publisher, and player URLs together (`development` and `live`
also configure `/voice`). Development embeds the staging sites by default.
To run the embeds locally, start `demos/sites` and set `PUBLIC_PUBLISH_URL` to
`http://localhost:5174` and `PUBLIC_WATCH_URL` to `http://localhost:5173`.
Configure the relay and API for those sites in `demos`. For `/boy` and `/carla`,
set `PUBLIC_RELAY_URL` in this repo to your local relay's URL.

### Local `/voice` development

A `/voice` call requests a relay token from the Worker's `POST /voice/token`
(`@moq/demo-voice/worker`), which `just dev` does not serve. To test it locally,
run a relay that verifies a test key for the `voice` project and allows
unauthenticated subscriptions to `voice/status`, run a voice worker against it,
and serve the built site through Wrangler:

```bash
moq auth generate --out voice.jwk
printf 'VOICE_KEY=%s\nTURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA\n' "$(cat voice.jwk)" > .dev.vars
bun astro build --mode development && \
  just install-worker && \
  worker/node_modules/.bin/wrangler dev
```

The Turnstile keys in `.env.development` and above are Cloudflare's
always-passing test keys. They return `example.com` even on localhost, so
`wrangler.jsonc` sets `VOICE_TURNSTILE_HOSTNAMES=example.com` for local use.
Named environments don't inherit this setting. Live verifies the request
hostname (`moq.dev`).

`/voice` is configured only in `development` and
`live` (not `staging`): those environments set `PUBLIC_VOICE_RELAY_URL`,
`PUBLIC_VOICE_PROJECT`, and `PUBLIC_TURNSTILE_SITE_KEY` in `.env.<mode>`,
`VOICE_PROJECT` in `wrangler.jsonc`, and the `VOICE_KEY` and
`TURNSTILE_SECRET_KEY` Worker secrets. On `staging` (or whenever these are
unset), `/voice` reports that it is not configured.

## Deploy

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) deploys `moq.dev`
to Cloudflare:

- Pushing to `main` deploys **staging** (`new.moq.dev`, marked `noindex`).
- Pushing to the protected `release` branch deploys **production** (`moq.dev`).
- `moq.pub` and `moq.watch` deploy from
  [moq-dev/demos](https://github.com/moq-dev/demos).

Every deploy uploads a Cloudflare Worker version, smoke-checks its isolated
preview URL, promotes it to 100% traffic, and smoke-checks the public hostname.
If the public smoke fails, the recipe immediately restores the version that was
active before the upload. A separate post-deploy job probes `doc.moq.dev` and
the configured `moq.pub`/`moq.watch` origins. Those third-party probes alert on
failure without rolling back a healthy `moq.dev` Worker.

To release, open a PR from `main` into `release` and land it as a merge commit;
backports are PRs directly onto `release`. Before merging a release PR, verify
that the hosted sites use `api.kixel.ai` for credentials and `cdn.kixel.ai` for
media. Start a private broadcast on `moq.pub` and open its tokenless share link
in a separate browser session. Confirm that `POST /v1/try/token` and
`POST /v1/try/watch` succeed and that `moq.watch` plays the broadcast.

For manual uploads from a workstation:

```bash
just deploy       # build and version-deploy staging (new.moq.dev)
just deploy live  # build and version-deploy production (moq.dev)
just rollback     # restore the prior staging Worker version
just rollback live # restore the prior production Worker version
```

For a previously built `dist/`, `just deploy-version staging` or
`just deploy-version live` runs the upload, preview smoke, 100% promotion, and
public smoke sequence directly. `just rollback <staging|live>` uses Wrangler's
version history and does not rebuild or upload files. It refuses to toggle
forward when the latest deployment is already marked as a rollback. An
explicit version ID can be supplied as a second argument after verifying it.

## License

Licensed under either:

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE) or https://www.apache.org/licenses/LICENSE-2.0)
- MIT license ([LICENSE-MIT](LICENSE-MIT) or https://opensource.org/licenses/MIT)
