#!/usr/bin/env just --justfile

# Using Just: https://github.com/casey/just?tab=readme-ov-file#installation

# List all of the available commands.
default:
  just --list

# Install the locked dependencies, which also builds @moq/libav.
install:
	bun install --frozen-lockfile

# Run the checks.
check: install
	# Lint the JS packages
	bunx biome check

	# Make sure Typescript compiles
	bunx tsc --noEmit --runExternalCode

	# Validate the quest tree
	quest check

# Run before pushing (Kixel Queue also runs this before landing to main): no CI runs on pull requests.
# The checks and tests, a live build of all three sites with its rendered pages checked, and the Bun pin.
ci: check test (build "live")
	bun scripts/check-pages.ts

	# package.json's Bun pin matches this revision's flake, even from a shell
	# entered at an older revision.
	system=$(nix eval --raw --impure --expr builtins.currentSystem) && nix build --no-link ".#checks.$system.bun-version"

# Automatically fix some issues.
fix:
	# Fix the JS packages
	bun i

	# Format and lint
	bunx biome check --fix

# Run the tests.
test:
	bun test

# Render the social announcement cards (tools/cards/cards.ts) to PNG with the
# devshell's Playwright Chromium: `just cards` for all, `just cards <slug>...`
# for some, `--html` to keep the page for tweaking. Output lands in
# tools/cards/out/, which is ignored; the PNGs are posted, not committed.
cards *args:
	bun i
	bun tools/cards/render.ts {{args}}

# Regenerate every per-page and per-blog-post OG card under public/og/ and public/layout/og.png.
og *args:
	bun i
	bun tools/cards/render.ts --og {{args}}

# Trace hand-drawn PNGs into SVGs beside them (tools/drawn/trace.ts). Then delete
# each PNG and point its references at the SVG; a cover still gets a PNG og:image.
trace *args:
	bun tools/drawn/trace.ts {{args}}

# Update the NPM dependencies within their package.json ranges, then list what is still behind.
upgrade:
	bun update
	bun outdated

# Build all three sites, after `just install`.
build mode="live":
	bun astro build --mode {{mode}}

	# Only the built HTML shows whether each page's social card renders.
	bun scripts/check-og.ts

	# The moq.pub and moq.watch player sites, which share these .env files.
	bun vite build sites/pub --mode {{mode}}
	bun vite build sites/watch --mode {{mode}}

	# Staging marks every static asset noindex (src/lib/robots.ts).
	bun scripts/headers.ts {{mode}} dist sites/pub/dist sites/watch/dist

# Build and deploy all three sites to Cloudflare.
deploy env="staging": install (build env) (deploy-upload env)

# Upload the already built sites to Cloudflare.
deploy-upload env="staging":
	bun wrangler deploy --config sites/pub/wrangler.jsonc --env {{env}}
	bun wrangler deploy --config sites/watch/wrangler.jsonc --env {{env}}
	bun wrangler deploy --env {{env}}

dev:
	bun i

	# Run the web development server
	bun astro dev --open

# Run the moq.pub development server on :5174.
dev-pub:
	bun i
	bun vite sites/pub --open

# Run the moq.watch development server on :5173.
dev-watch:
	bun i
	bun vite sites/watch --open

prod: install (build "live")
	bun astro preview --open

# Print AI crawler and agent traffic to the moq.dev zone for the last 7 days (quest/m2/agent-traffic.md).
agent-traffic *args:
	@CLOUDFLARE_OBSERVABILITY_TOKEN="$(bws secret list | jq -r '.[] | select(.key == "cloudflare-observability-token") | .value')" \
	CLOUDFLARE_CRAWLER_HINTS_TOKEN="$(bws secret list | jq -r '.[] | select(.key == "cloudflare-moq-dev-crawler-hints") | .value')" \
	bun tools/agent-traffic/report.ts {{args}}
