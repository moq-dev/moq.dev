<p align="center">
	<img height="128px" src="https://github.com/moq-dev/moq/blob/main/.github/logo.svg" alt="Media over QUIC">
</p>

This repository contains the code for three sites:

-   [moq.dev](https://moq.dev) — the blog and demos, in `src/`
-   [moq.pub](https://moq.pub) — a bare-bones publisher, in `sites/pub`
-   [moq.watch](https://moq.watch) — a bare-bones player, in `sites/watch`

The player sites require `/<project>/<broadcast>`. A bare moq.pub URL mints a
private broadcast in `try` using the configured API. Share its watch link,
which carries no publish token. Anyone with that link can watch; other visitors
cannot list the broadcasts. Credentials last one hour.

Legacy `?project=&name=` links require both values. The moq.dev watch page also
requires both, for example `/watch?project=demo&name=bbb.hang`. There is no
implicit project. Explicit public `demo` streams and the `anon` sandbox remain
available.

For a named broadcast, use the same path on both sites, for example
`https://moq.pub/anon/YOUR_NAME.hang` and `https://moq.watch/anon/YOUR_NAME.hang`.
Use `?relay=<url>` to override the relay base URL. Each site appends the project
and forwards `?jwt=<token>` to the relay. Never share a publish token with viewers.

Media connects directly to the relay. Private demos also mint credentials on the
API configured by `PUBLIC_API_URL`: `PUBLIC_TRY_API="v1"` calls `/v1/try/token`
and `/v1/try/watch`, and `"legacy"` calls `/try/token` and `/try/watch`.
You'll either need to run a local server using [moq](https://github.com/moq-dev/moq) or use a public server such as `cdn.moq.dev`.

Join the [Discord](https://discord.moq.dev) for updates and discussion.

## Setup

The toolchain (`bun`, `node`, `just`) is pinned in `flake.nix`:

```bash
nix develop -c just dev
```

The Nix shell supports Linux (x86-64 and ARM64) and Apple Silicon macOS.
Intel Macs should use the manual setup below; the pinned nixpkgs no longer
supports Intel macOS.

With [direnv](https://direnv.net/) installed, `direnv allow` loads that shell
automatically on every `cd` into the repo.
Coding agents inherit the shell that launched them, so start one inside that
shell, such as `nix develop -c claude`.
Running `just check` or `just ci` also uses the host [`quest`](https://github.com/kixel-ai/quest/blob/main/SETUP.md) CLI on `PATH`.

Don't have Nix? Install `bun`, Node.js 24, `just`, and Python 3 yourself, matching the `bun`
version in `packageManager`. You still need `nix` on your `PATH`: the `@moq/*`
packages build from the `moq` submodule, and its `@moq/libav` is built with Nix.
Either way, fetch the submodule and install with `bun`:

```bash
git submodule update --init
bun i
```

## Development

Run a development web server:

```bash
just dev         # moq.dev
just dev-pub     # moq.pub, on :5174
just dev-watch   # moq.watch, on :5173
```

The repo-root `.env.<mode>` files configure the API, relay, publisher, and player
URLs together. For a local moq.pro stack, override `PUBLIC_API_URL` and
`PUBLIC_RELAY_URL` with the ports printed by `just dev` in that repository.

### /voice

A call needs a token from the Worker's `POST /voice/token` (`worker/voice.ts`), which `just dev`
doesn't serve. To try one locally, run a relay that verifies a test key for the `voice` project
and lets anyone subscribe to `voice/status`, and a voice worker on it, then serve the built site with
the Worker:

```bash
moq auth generate --out voice.jwk
printf 'VOICE_KEY=%s\nTURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA\n' "$(cat voice.jwk)" > .dev.vars
bun astro build --mode development && bunx wrangler dev
```

The Turnstile keys are Cloudflare's always-passing test keys. Deployed sites set `PUBLIC_VOICE_RELAY_URL`,
`PUBLIC_VOICE_PROJECT` and `PUBLIC_TURNSTILE_SITE_KEY` in `.env.<mode>`, `VOICE_PROJECT` in `wrangler.jsonc`, and the
`VOICE_KEY` and `TURNSTILE_SECRET_KEY` Worker secrets; without them `/voice` says it isn't set up.

## Deploy

GitHub Actions (`.github/workflows/deploy.yml`) deploys all three sites to
Cloudflare: every push to `main` deploys staging (new.moq.dev, new.moq.pub,
new.moq.watch), and every push to the protected `release` branch deploys
production. To release, open a PR from `main` into `release` and land it as a
merge commit; backports are PRs onto `release`. Before merging a release PR,
check that the private `try` project in moq.pro's live environment is deployed
and seeded for these clients.

`just deploy` builds and uploads from a laptop instead, staging by default;
`just deploy live` goes to production.

## License

Licensed under either:

-   Apache License, Version 2.0, ([LICENSE-APACHE](LICENSE-APACHE) or http://www.apache.org/licenses/LICENSE-2.0)
-   MIT license ([LICENSE-MIT](LICENSE-MIT) or http://opensource.org/licenses/MIT)
