# Worker, `/voice`, and Deploy

`worker/index.ts` is the Cloudflare Worker (`wrangler.jsonc`) serving built
static assets from `dist/`, `Accept: text/markdown` negotiation, Go vanity
imports (`moq.dev/moq`, `moq.dev/moq-ffi`), `POST /voice/token`, custom 404s,
and staging `X-Robots-Tag: noindex`.

## Local `/voice` development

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
Named environments do not inherit this setting; live verifies the request
hostname (`moq.dev`).

`/voice` is configured only in `development` and `live` (not `staging`): those
environments set `PUBLIC_VOICE_RELAY_URL`, `PUBLIC_VOICE_PROJECT`, and
`PUBLIC_TURNSTILE_SITE_KEY` in `.env.<mode>`, `VOICE_PROJECT` in
`wrangler.jsonc`, and the `VOICE_KEY` and `TURNSTILE_SECRET_KEY` Worker
secrets. On `staging` (or whenever these are unset), `/voice` reports that it
is not configured.

## Deploy and rollback

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) deploys
`moq.dev` to Cloudflare:

- Pushing to `main` deploys **staging** (`new.moq.dev`, marked `noindex`).
- Pushing to the protected `release` branch deploys **production** (`moq.dev`).
- A push to either branch that touches only the workflow's `paths-ignore` list
  (`quest/`, docs, `tools/`, and agent files) starts no deploy, and never
  replaces one that is queued or running for an earlier push.
- `moq.pub` and `moq.watch` deploy from
  [moq-dev/demos](https://github.com/moq-dev/demos).

Every deploy uploads a Cloudflare Worker version, smoke-checks its isolated
preview URL, promotes it to 100% traffic, and smoke-checks the public hostname.
Both smokes retry for up to two minutes, while Cloudflare routes the new preview
hostname and while old isolates drain. If the public smoke still fails, the
recipe restores the version that was active before the upload. A separate post-deploy job probes the links to
`doc.moq.dev`, `demo.moq.dev`, and `bench.moq.dev` in the built pages, plus the
configured `moq.pub`/`moq.watch` origins, without rolling back a healthy
`moq.dev` Worker. That `external-links` job also verifies `/demo` parity against
`demo.moq.dev/demos.json`.

To release, open a PR from `main` into `release` and land it as a merge commit;
backports are PRs directly onto `release`. Before merging a release PR, verify
that the hosted sites use `api.kixel.ai` for credentials and `cdn.kixel.ai` for
media. Start a private broadcast on `moq.pub` and open its tokenless share link
in a separate browser session. Confirm that `POST /v1/try/token` and
`POST /v1/try/watch` succeed and that `moq.watch` plays the broadcast.

For manual uploads from a workstation:

```bash
just deploy        # build and version-deploy staging (new.moq.dev)
just deploy live   # build and version-deploy production (moq.dev)
just rollback      # restore the prior staging Worker version
just rollback live # restore the prior production Worker version
```

For a previously built `dist/`, `just deploy-version staging` or
`just deploy-version live` runs the upload, preview smoke, 100% promotion, and
public smoke sequence directly. `just rollback <staging|live>` uses Wrangler's
version history and does not rebuild or upload files. It refuses to toggle
forward when the latest deployment is already marked as a rollback; supply an
explicit version ID as the second argument after verifying it.
