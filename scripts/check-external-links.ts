#!/usr/bin/env bun

/**
 * Probe links to our other sites after a deploy. This is intentionally separate from
 * deploy-smoke.ts. An outage on one of them should alert maintainers,
 * while leaving the already smoke-verified moq.dev Worker in place.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { decodeHTMLAttribute } from "entities";

export type Mode = "staging" | "live";

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_CONCURRENCY = 4;
// Stops at the delimiters HTML and Markdown put around a URL.
const LINK_URL = /https:\/\/(?:doc|demo|bench)\.moq\.dev[^\s"'<>()[\]`|\\]*/gi;
const LINK_KINDS = { "doc.moq.dev": "doc", "demo.moq.dev": "demo", "bench.moq.dev": "bench" } as const;

export type ProbeTarget = {
	url: URL;
	kind: (typeof LINK_KINDS)[keyof typeof LINK_KINDS] | "embed";
};

export type ProbeOptions = {
	timeoutMs?: number;
	concurrency?: number;
	fetcher?: Fetcher;
};

export type Fetcher = (input: URL | RequestInfo, init?: RequestInit) => Promise<Response>;

export type ProbeResult = ProbeTarget & {
	status?: number;
	method: "HEAD" | "GET";
	error?: string;
};

function cleanUrl(raw: string): string {
	return raw.replace(/[.,;:!?]+$/, "");
}

/** Expand redirects' wildcard target to one concrete, meaningful probe. */
export function expandSplat(url: URL): URL {
	if (!url.pathname.includes(":splat")) return url;
	const expanded = new URL(url);
	expanded.pathname = expanded.pathname.replaceAll(":splat", "index.json");
	return expanded;
}

export function extractLinks(contents: Iterable<string>): ProbeTarget[] {
	const links = new Map<string, ProbeTarget>();
	for (const text of contents) {
		for (const match of text.matchAll(LINK_URL)) {
			const raw = match[0];
			try {
				const url = expandSplat(new URL(cleanUrl(raw)));
				// Never sent, so links to several anchors need only one probe.
				url.hash = "";
				// The pattern also matches longer hosts, such as doc.moq.dev.example.com.
				const kind = LINK_KINDS[url.hostname as keyof typeof LINK_KINDS];
				if (kind) links.set(url.toString(), { url, kind });
			} catch {
				// A malformed string embedded in a page is ignored. The build's own
				// link checker catches malformed local markup before this probe runs.
			}
		}
	}
	return [...links.values()].sort((a, b) => a.url.toString().localeCompare(b.url.toString()));
}

export function targetsFor(mode: Mode, contents: Iterable<string>): ProbeTarget[] {
	const embeds =
		mode === "staging"
			? ["https://new.moq.pub/", "https://new.moq.watch/"]
			: ["https://moq.pub/", "https://moq.watch/"];
	return [...extractLinks(contents), ...embeds.map((value) => ({ url: new URL(value), kind: "embed" as const }))];
}

export function parseArgs(argv: string[]): { mode: Mode; dist: string; publicDir: string; options: ProbeOptions } {
	let mode: string | undefined;
	let dist = "dist";
	let publicDir = "public";
	let timeoutMs = DEFAULT_TIMEOUT_MS;
	let concurrency = DEFAULT_CONCURRENCY;
	let positionalDist = false;
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		switch (arg) {
			case "--mode":
				mode = argv[++i];
				break;
			case "--dist":
				dist = argv[++i] ?? "";
				break;
			case "--public":
				publicDir = argv[++i] ?? "";
				break;
			case "--timeout-ms":
				timeoutMs = Number(argv[++i]);
				break;
			case "--concurrency":
				concurrency = Number(argv[++i]);
				break;
			default:
				if (!mode && (arg === "staging" || arg === "live")) mode = arg;
				else if (mode && !positionalDist) {
					dist = arg;
					positionalDist = true;
				} else throw new Error(`unknown argument ${arg}`);
		}
	}
	if (mode !== "staging" && mode !== "live")
		throw new Error("usage: bun scripts/check-external-links.ts <staging|live> [dist]");
	if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error("--timeout-ms must be a positive integer");
	if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a positive integer");
	return { mode, dist, publicDir, options: { timeoutMs, concurrency } };
}

async function probe(target: ProbeTarget, options: Required<ProbeOptions>): Promise<ProbeResult> {
	let headError: string | undefined;
	try {
		const response = await options.fetcher(target.url, {
			method: "HEAD",
			signal: AbortSignal.timeout(options.timeoutMs),
		});
		await response.body?.cancel();
		if (response.status >= 200 && response.status < 400) return { ...target, method: "HEAD", status: response.status };
		if (response.status !== 405 && response.status !== 501)
			return { ...target, method: "HEAD", status: response.status };
	} catch (error) {
		headError = error instanceof Error ? error.message : String(error);
	}

	try {
		const response = await options.fetcher(target.url, {
			method: "GET",
			signal: AbortSignal.timeout(options.timeoutMs),
		});
		await response.body?.cancel();
		return { ...target, method: "GET", status: response.status };
	} catch (error) {
		return {
			...target,
			method: "GET",
			error: `${error instanceof Error ? error.message : String(error)}${headError ? ` (HEAD: ${headError})` : ""}`,
		};
	}
}

export async function probeTargets(targets: ProbeTarget[], options: ProbeOptions = {}): Promise<ProbeResult[]> {
	const resolved: Required<ProbeOptions> = {
		timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
		concurrency: options.concurrency ?? DEFAULT_CONCURRENCY,
		fetcher: options.fetcher ?? fetch,
	};
	if (!Number.isInteger(resolved.timeoutMs) || resolved.timeoutMs < 1) throw new Error("timeoutMs must be positive");
	if (!Number.isInteger(resolved.concurrency) || resolved.concurrency < 1)
		throw new Error("concurrency must be positive");

	const results: ProbeResult[] = [];
	let next = 0;
	async function worker() {
		while (true) {
			const index = next++;
			if (index >= targets.length) return;
			results[index] = await probe(targets[index], resolved);
		}
	}
	await Promise.all(Array.from({ length: Math.min(resolved.concurrency, targets.length) }, () => worker()));
	return results;
}

/** Every built page and Markdown version except the frozen blog posts, plus llms.txt and the redirects. */
export async function readInputs(dist: string, publicDir: string): Promise<string[]> {
	const pages = Array.from(new Bun.Glob("**/*.{html,md}").scanSync({ cwd: dist }), (path) => path.replaceAll("\\", "/"))
		.filter((path) => path === "blog/index.html" || !path.startsWith("blog/"))
		.sort();
	if (!pages.includes("index.html")) throw new Error(`no index.html in ${dist}`);
	const files = [join(dist, "llms.txt"), join(publicDir, "_redirects"), ...pages.map((path) => join(dist, path))];
	return Promise.all(
		files.map(async (file) => {
			try {
				const text = await readFile(file, "utf8");
				if (file.endsWith(".html")) return decodeHTMLAttribute(text);
				// Markdown may escape punctuation in a visible URL, such as `foo\_bar`.
				return file.endsWith(".md") ? text.replace(/\\([!-/:-@[-`{-~])/g, "$1") : text;
			} catch (error) {
				throw new Error(`cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}),
	);
}

export async function runProbe(
	mode: Mode,
	contents: Iterable<string>,
	options: ProbeOptions = {},
): Promise<ProbeResult[]> {
	const targets = targetsFor(mode, contents);
	if (!targets.length) throw new Error("no external URLs found to probe");
	const results = await probeTargets(targets, options);
	const failures = results.filter(
		(result) => result.error || result.status === undefined || result.status < 200 || result.status >= 400,
	);
	for (const result of failures) {
		const detail = result.error ?? `HTTP ${result.status}`;
		console.error(`::error::${result.kind} link ${result.url} failed via ${result.method}: ${detail}`);
	}
	if (failures.length) throw new Error(`${failures.length} external link probe(s) failed`);
	return results;
}

if (import.meta.main) {
	try {
		const { mode, dist, publicDir, options } = parseArgs(process.argv.slice(2));
		const contents = await readInputs(dist, publicDir);
		const results = await runProbe(mode, contents, options);
		console.log(`Checked ${results.length} external ${mode} link(s).`);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
}
