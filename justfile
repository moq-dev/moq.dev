#!/usr/bin/env just --justfile

# Using Just: https://github.com/casey/just?tab=readme-ov-file#installation

# List all of the available commands.
default:
  just --list

# Install the locked dependencies.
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
	bun scripts/check-pages.ts live dist
	just build staging .tmp/dist-staging
	bun scripts/check-pages.ts staging .tmp/dist-staging
	just install-worker

	# Compare the branch's Worker inputs. The queue may have only the candidate
	# and its parent, or just the candidate (always validate in that case).
	if ! base=$(git merge-base origin/main HEAD 2>/dev/null || git rev-parse --verify --quiet HEAD~1) || \
	   ! git diff --quiet "$base" -- worker/ wrangler.jsonc demos src/lib/robots.ts src/lib/site.ts bun.lock; then \
		worker/node_modules/.bin/wrangler deploy --env live --dry-run --outdir .tmp/wrangler-check; \
	fi

	# Surface bundling errors before Wrangler's dev proxy starts accepting requests.
	CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_SEND_METRICS=false node worker/check-dist.mjs

	# Run against the dist/ produced above. The recipe enters the browser shell
	# only here, so ordinary checks stay in the lean default shell.
	just _smoke

_smoke:
	#!/usr/bin/env bash
	set -euo pipefail
	if [[ -z ${PLAYWRIGHT_NODE_PATH:-} || -z ${PLAYWRIGHT_BROWSERS_PATH:-} ]]; then
		exec nix develop .#browser --command just _smoke
	fi
	bun scripts/smoke.ts

# Build dist/ and run the same browser gate used by `just ci`.
smoke: _pages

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
	key=$(jq -er '.packageManager' package.json | sha256sum flake.nix flake.lock - | sha256sum | cut -d' ' -f1)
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
	# Give each stage a process group so cancellation reaches the tools run by just.
	set -m
	cleanup() {
		trap '' INT TERM
		for pid in $(jobs -p); do
			kill -TERM -- "-$pid" 2>/dev/null || true
		done
		wait
		rm -rf "$log_dir"
	}
	trap cleanup EXIT
	trap 'exit 130' INT
	trap 'exit 143' TERM

	stages=(_lint _types _quests test _pages _bun-pin)
	pids=()
	for stage in "${stages[@]}"; do
		just "$stage" >"$log_dir/$stage.log" 2>&1 &
		pids+=("$!")
	done

	# Wait for every stage, even when more than one fails.
	failed=0
	for i in "${!pids[@]}"; do
		status=0
		wait "${pids[i]}" || status=$?
		cat "$log_dir/${stages[i]}.log"
		if (( status != 0 )); then
			echo "CI stage ${stages[i]#_} failed (exit $status)" >&2
			failed=1
		fi
	done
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

# Trace hand-drawn PNGs into SVGs beside them (tools/drawn/trace.ts). Then delete
# each PNG and point its references at the SVG.
[positional-arguments]
trace *args:
	#!/usr/bin/env bash
	for tool in potrace magick rsvg-convert; do
		if ! command -v "$tool" >/dev/null; then
			exec nix develop .#art --command bun tools/drawn/trace.ts "$@"
		fi
	done
	exec bun tools/drawn/trace.ts "$@"

# Update root dependencies within their ranges and list outdated packages, including the pinned Worker CLI.
upgrade:
	bun update
	bun outdated
	bun outdated --cwd worker

# Build the site, after `just install`.
build mode="live" out="dist":
	bun astro build --mode {{quote(mode)}} --outDir {{quote(out)}}

	# Only the built HTML shows whether each page's social card renders.
	bun scripts/check-og.ts {{quote(out)}}

	# Staging marks every static asset noindex (src/lib/robots.ts).
	bun scripts/headers.ts {{quote(mode)}} {{quote(out)}}

# Build and deploy to Cloudflare.
deploy env="staging": install (build env) (deploy-upload env)

# Bun accepts a missing lockfile even with --frozen-lockfile.
install-worker:
	test -s worker/package.json && test -s worker/bun.lock
	bun install --cwd worker --frozen-lockfile

# Upload the already built site to Cloudflare.
deploy-upload env="staging": install-worker
	worker/node_modules/.bin/wrangler deploy --env {{env}}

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
[positional-arguments]
agent-traffic *args:
	@bws exec \
		-e CLOUDFLARE_OBSERVABILITY_TOKEN=cloudflare-observability-token \
		-e CLOUDFLARE_CRAWLER_HINTS_TOKEN=cloudflare-moq-dev-crawler-hints \
		-- bun tools/agent-traffic/report.ts "$@"
