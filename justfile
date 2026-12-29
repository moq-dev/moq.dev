#!/usr/bin/env just --justfile

# Using Just: https://github.com/casey/just?tab=readme-ov-file#installation

# List all of the available commands.
default:
  just --list

# Install the locked dependencies, which also builds @moq/libav.
install:
	bun install --frozen-lockfile

# Run the checks.
check: install _lint _types _quests

_lint:
	bunx biome check

_types:
	bunx tsc --noEmit --runExternalCode

_quests:
	quest check

_pages: (build "live")
	bun scripts/check-pages.ts

_bun-pin:
	#!/usr/bin/env bash
	set -euo pipefail
	# queue-build.yml enters the candidate's exact dev shell.
	if [[ ${GITHUB_ACTIONS:-} == true ]]; then
		pin=$(jq -er '.packageManager | sub("[+]sha.*$"; "")' package.json)
		actual="bun@$(bun --version)"
		if [[ "$pin" != "$actual" ]]; then
			echo "package.json pins $pin but the dev shell provides $actual" >&2
			exit 1
		fi
		exit 0
	fi

	# Local shells may predate this revision. Cache only successful flake checks.
	stamp=.tmp/bun-version.stamp
	key=$(sha256sum flake.nix flake.lock package.json | sha256sum | cut -d' ' -f1)
	if [[ -f $stamp && $(<"$stamp") == "$key" ]]; then
		echo "Bun pin unchanged"
		exit 0
	fi
	system=$(nix eval --raw --impure --expr builtins.currentSystem)
	nix build --no-link ".#checks.$system.bun-version"
	mkdir -p .tmp
	printf '%s\n' "$key" > "$stamp"

# Run before pushing (Kixel Queue also runs this before landing to main): no CI runs on pull requests.
ci: install
	#!/usr/bin/env bash
	set -eu
	log_dir=$(mktemp -d)
	trap 'rm -rf "$log_dir"' EXIT
	stages=(_lint _types _quests test _pages _bun-pin)
	pids=()
	for stage in "${stages[@]}"; do
		just "$stage" >"$log_dir/$stage.log" 2>&1 &
		pids+=("$!")
	done

	# Wait for every stage, even when more than one fails.
	failed=0
	failed_stages=()
	for i in "${!pids[@]}"; do
		status=0
		wait "${pids[i]}" || status=$?
		cat "$log_dir/${stages[i]}.log"
		if (( status != 0 )); then
			failed_stages+=("${stages[i]#_} (exit $status)")
			failed=1
		fi
	done
	if (( failed )); then
		echo "CI failed stages: ${failed_stages[*]}" >&2
	fi
	exit "$failed"

# Automatically fix some issues.
fix:
	# Fix the JS packages
	bun i

	# Format and lint
	bunx biome check --fix

# Run the tests.
test:
	bun test

# Render announcement cards to tools/cards/out/ with Chromium from the art shell.
# Pass slugs to select cards and --html to keep the page for tweaking.
[positional-arguments]
cards *args:
	#!/usr/bin/env bash
	set -e
	if [[ -z ${PLAYWRIGHT_NODE_PATH:-} || -z ${PLAYWRIGHT_BROWSERS_PATH:-} ]]; then
		exec nix develop .#art --command just cards "$@"
	fi
	bun i
	exec bun tools/cards/render.ts "$@"

# Regenerate every per-page and per-blog-post OG card under public/og/ and public/layout/og.png.
[positional-arguments]
og *args:
	#!/usr/bin/env bash
	exec just cards --og "$@"

# Trace hand-drawn PNGs into SVGs beside them (tools/drawn/trace.ts). Then delete
# each PNG and point its references at the SVG; a cover still gets a PNG og:image.
[positional-arguments]
trace *args:
	#!/usr/bin/env bash
	for tool in potrace magick rsvg-convert; do
		if ! command -v "$tool" >/dev/null; then
			exec nix develop .#art --command bun tools/drawn/trace.ts "$@"
		fi
	done
	exec bun tools/drawn/trace.ts "$@"

# Update the NPM dependencies within their package.json ranges, then list what is still behind.
upgrade:
	bun update
	bun outdated

# Build the site, after `just install`.
build mode="live":
	bun astro build --mode {{quote(mode)}}

	# Only the built HTML shows whether each page's social card renders.
	bun scripts/check-og.ts

	# Staging marks every static asset noindex (src/lib/robots.ts).
	bun scripts/headers.ts {{quote(mode)}} dist

# Build and deploy to Cloudflare.
deploy env="staging": install (build env) (deploy-upload env)

# Upload the already built site to Cloudflare.
deploy-upload env="staging":
	bun wrangler deploy --env {{env}}

[positional-arguments]
dev *args: install
	@just _serve dev "$@"

[positional-arguments]
prod mode="live" *args: install (build mode)
	@shift && just _serve preview "$@"

[positional-arguments]
_serve +args:
	#!/usr/bin/env bash
	if [[ -t 1 && -z ${CI+x} && -z ${NO_OPEN+x} ]]; then
		set -- "$@" --open
	fi
	exec bun astro "$@"

# Print AI crawler and agent traffic to the moq.dev zone for the last 7 days.
agent-traffic *args:
	@CLOUDFLARE_OBSERVABILITY_TOKEN="$(bws secret list | jq -r '.[] | select(.key == "cloudflare-observability-token") | .value')" \
	CLOUDFLARE_CRAWLER_HINTS_TOKEN="$(bws secret list | jq -r '.[] | select(.key == "cloudflare-moq-dev-crawler-hints") | .value')" \
	bun tools/agent-traffic/report.ts {{args}}
