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
	bunx biome check --error-on-warnings

_types:
	bunx tsc --noEmit --runExternalCode

_quests:
	quest check

_pages:
	#!/usr/bin/env bash
	set -euo pipefail
	log_dir=$(mktemp -d)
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

	run_group() {
		local failed=0 name pid status
		while (( $# >= 2 )); do
			name=$1 pid=$2
			shift 2
			status=0
			wait "$pid" || status=$?
			cat "$log_dir/$name.log"
			if (( status != 0 )); then
				echo "Pages stage $name failed (exit $status)" >&2
				failed=1
			fi
		done
		return "$failed"
	}

	just build live >"$log_dir/live.log" 2>&1 && \
		bun scripts/check-pages.ts live dist >>"$log_dir/live.log" 2>&1 &
	live_pid=$!
	just build staging .tmp/dist-staging >"$log_dir/staging.log" 2>&1 && \
		bun scripts/check-pages.ts staging .tmp/dist-staging >>"$log_dir/staging.log" 2>&1 &
	staging_pid=$!
	just install-worker >"$log_dir/install-worker.log" 2>&1 &
	install_worker_pid=$!

	run_group live "$live_pid" staging "$staging_pid" install-worker "$install_worker_pid" || exit $?

	just _smoke >"$log_dir/smoke.log" 2>&1 &
	smoke_pid=$!
	# Surface bundling errors before Wrangler's dev proxy starts accepting requests.
	WRANGLER_SEND_METRICS=false worker/node_modules/.bin/wrangler deploy --env live --dry-run --outdir .tmp/wrangler-check >"$log_dir/worker.log" 2>&1 && \
		CLOUDFLARE_CF_FETCH_ENABLED=false WRANGLER_SEND_METRICS=false node worker/check-dist.mjs >>"$log_dir/worker.log" 2>&1 &
	worker_pid=$!

	run_group smoke "$smoke_pid" worker "$worker_pid" || exit $?

_smoke:
	#!/usr/bin/env bash
	set -euo pipefail
	if [[ -z ${PLAYWRIGHT_NODE_PATH:-} || -z ${PLAYWRIGHT_BROWSERS_PATH:-} ]]; then
		exec nix develop .#browser --command just _smoke
	fi
	bun scripts/smoke.ts

# Build dist/ and run the same browser gate used by `just ci`.
smoke: install (build "live") _smoke

_bun-pin:
	#!/usr/bin/env bash
	set -euo pipefail
	pin=$(jq -er '.packageManager | sub("[+]sha.*$"; "")' package.json)
	# queue-build.yml enters the candidate's exact dev shell.
	if [[ ${GITHUB_ACTIONS:-} == true ]]; then
		actual="bun@$(bun --version)"
		if [[ "$pin" != "$actual" ]]; then
			echo "package.json pins $pin but the dev shell provides $actual" >&2
			exit 1
		fi
		exit 0
	fi

	# Local shells may predate this revision. Evaluate the flake's pinned Bun directly
	# without copying the working tree into the Nix store.
	system=$(nix eval --raw --impure --expr builtins.currentSystem)
	flake_bun=$(nix eval --no-warn-dirty --raw ".#devShells.$system.browser.nativeBuildInputs" \
		--apply 'xs: (builtins.head (builtins.filter (x: (x.pname or "") == "bun") xs)).version')
	actual="bun@$flake_bun"
	if [[ "$pin" != "$actual" ]]; then
		echo "package.json pins $pin but the flake provides $actual" >&2
		exit 1
	fi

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

# Build and deploy to Cloudflare through a preview smoke check and a versioned
# 100% promotion. The promotion is rolled back automatically if its public
# hostname fails the same Worker smoke suite.
deploy env="staging": install (build env) (deploy-version env)

# Bun accepts a missing lockfile even with --frozen-lockfile.
install-worker:
	test -s worker/package.json && test -s worker/bun.lock
	bun install --cwd worker --frozen-lockfile

# Upload the already built site, smoke the isolated preview, and promote it.
# This recipe intentionally requires an existing active version so every failed
# promotion has a known, explicit rollback target.
deploy-version env="staging": install-worker
	#!/usr/bin/env bash
	set -euo pipefail
	env_name='{{env}}'
	case "$env_name" in
		staging) public_url='https://new.moq.dev' ;;
		live) public_url='https://moq.dev' ;;
		*) echo "unknown deploy environment: $env_name (expected staging or live)" >&2; exit 2 ;;
	esac
	wrangler='worker/node_modules/.bin/wrangler'
	if [[ ! -x "$wrangler" ]]; then
		echo "missing $wrangler; run just install-worker" >&2
		exit 1
	fi
	previous=$(
		"$wrangler" deployments status --env "$env_name" --json |
			jq -er '[.versions[] | select((.percentage | tonumber) == 100) | .version_id][0] // empty'
	) || {
		echo "could not determine the active $env_name Worker version" >&2
		exit 1
	}
	if [[ -z "$previous" ]]; then
		echo "the $env_name Worker has no active version to roll back to" >&2
		exit 1
	fi
	# Version uploads only receive a preview URL when the remote Worker
	# subdomain has previews enabled. Apply routes and that setting before the
	# upload, without deploying Worker code or shifting production traffic.
	"$wrangler" triggers deploy --env "$env_name"

	upload_output=$("$wrangler" versions upload --env "$env_name" --message "moq.dev $env_name version upload" 2>&1) || {
		printf '%s\n' "$upload_output" >&2
		exit 1
	}
	printf '%s\n' "$upload_output"
	version_id=$(sed -nE 's/^Worker Version ID:[[:space:]]*([0-9A-Fa-f-]+).*$/\1/p' <<<"$upload_output" | tail -n 1)
	preview_url=$(sed -nE 's/^Version Preview URL:[[:space:]]*(https:\/\/[^[:space:]]+).*$/\1/p' <<<"$upload_output" | tail -n 1)
	if [[ -z "$version_id" || -z "$preview_url" ]]; then
		echo "wrangler versions upload did not report a version ID and preview URL" >&2
		exit 1
	fi

	# A new preview hostname answers 404 until Cloudflare routes it, which can take longer than the upload's reply.
	bun scripts/deploy-smoke.ts --base "$preview_url" --mode "$env_name" --dist dist --version "$version_id" --preview --wait-ms 120000

	rollback_previous() {
		echo "Rolling $env_name back to Worker version $previous" >&2
		"$wrangler" versions deploy "$previous@100%" --env "$env_name" --yes --message "moq.dev $env_name automatic rollback"
	}
	if ! "$wrangler" versions deploy "$version_id@100%" --env "$env_name" --yes --message "moq.dev $env_name version promotion"; then
		echo "version promotion failed, restoring Worker version $previous" >&2
		rollback_previous
		exit 1
	fi
	# Cloudflare propagates versions across its edge asynchronously. The preview smoke already validated this exact
	# version, so keep retrying while old isolates drain: they have taken over 34s (#507).
	if ! bun scripts/deploy-smoke.ts --base "$public_url" --mode "$env_name" --dist dist --version "$version_id" --wait-ms 120000; then
		echo "public smoke failed, restoring Worker version $previous" >&2
		rollback_previous
		exit 1
	fi

# Gather the external link probe and every built file it can read in a new
# directory that needs no checkout or node_modules to run.
link-probe out dist="dist":
	#!/usr/bin/env bash
	set -euo pipefail
	out={{quote(out)}} dist={{quote(dist)}}
	mkdir "$out" "$out/public" "$out/dist"
	bun build scripts/check-external-links.ts --target=bun --outfile "$out/check-external-links.js"
	cp package.json "$out/"
	cp public/_redirects "$out/public/"
	# The probe itself skips the frozen posts, so copy them rather than repeat its filter.
	bun -e '
		import { cpSync, existsSync, mkdirSync } from "node:fs";
		import { dirname, join } from "node:path";
		const [dist, out] = process.argv.slice(1);
		const files = [...new Bun.Glob("**/*.{html,md}").scanSync({ cwd: dist, dot: true })];
		if (existsSync(join(dist, "llms.txt"))) files.push("llms.txt");
		for (const file of files) {
			mkdirSync(dirname(join(out, file)), { recursive: true });
			cpSync(join(dist, file), join(out, file));
		}
	' "$dist" "$out/dist"

# Restore the prior stable version without rebuilding or uploading anything.
rollback env="staging" version="": install-worker
	#!/usr/bin/env bash
	set -euo pipefail
	env_name='{{env}}'
	case "$env_name" in
		staging|live) ;;
		*) echo "unknown rollback environment: $env_name (expected staging or live)" >&2; exit 2 ;;
	esac
	wrangler='worker/node_modules/.bin/wrangler'
	if [[ -n '{{version}}' ]]; then
		version='{{version}}'
		if [[ ! "$version" =~ ^[0-9A-Fa-f-]{20,}$ ]]; then
			echo "invalid Worker version ID: $version" >&2
			exit 2
		fi
		"$wrangler" versions deploy "$version@100%" --env "$env_name" --yes --message "moq.dev $env_name manual rollback"
		exit 0
	fi
	latest_message=$(
		"$wrangler" deployments list --env "$env_name" --json |
			jq -r 'sort_by(.created_on) | last | .annotations["workers/message"] // ""'
	) || {
		echo "could not inspect the latest $env_name deployment before rollback" >&2
		exit 1
	}
	if [[ "$latest_message" == *rollback* ]]; then
		echo "the latest $env_name deployment is already a rollback; refusing to toggle to an unverified version" >&2
		echo "pass an explicit version ID as the second argument after verifying it" >&2
		exit 1
	fi
	"$wrangler" rollback --env "$env_name" --yes --message "moq.dev $env_name manual rollback"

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
