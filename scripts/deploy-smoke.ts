#!/usr/bin/env bun

/**
 * HTTP checks for a deployed moq.dev Worker.
 *
 * This suite deliberately only checks responses served by the Worker itself.
 * Links to doc.moq.dev and the demo sites are checked separately, because an
 * outage there must never roll back a healthy moq.dev deployment.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { markdownPath, SITE, workerFirst } from "../src/lib/site";
import { route } from "./check-links";

export type Mode = "staging" | "live";

/** Every build must produce these, so they are checked even when the build lacks them. */
const METADATA_ROUTES = ["/llms.txt", "/llms-full.txt", "/blog.json", "/sitemap.xml", "/rss.xml", "/layout/og.png"];

/** The pages to check without a build to list them. */
const CRITICAL_ROUTES = ["/", "/blog/"];

const DEFAULT_TIMEOUT_MS = 10_000;
const HTML_CONTENT_TYPE = "text/html";
const MARKDOWN_CONTENT_TYPE = "text/markdown";

export type SmokeOptions = {
	base: URL;
	mode: Mode;
	timeoutMs?: number;
	/** Build output containing the Worker assets copied to /assets/. */
	dist?: string;
	expectedVersion?: string;
	waitMs?: number;
	pollMs?: number;
	preview?: boolean;
};

export function parseArgs(argv: string[]): SmokeOptions {
	let base: string | undefined;
	let mode: string | undefined;
	let timeoutMs = DEFAULT_TIMEOUT_MS;
	let dist = "dist";
	let expectedVersion: string | undefined;
	let waitMs = 0;
	let pollMs = 2000;
	let preview = false;
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		switch (arg) {
			case "--base":
				base = argv[++i];
				break;
			case "--mode":
				mode = argv[++i];
				break;
			case "--timeout-ms":
				timeoutMs = Number(argv[++i]);
				break;
			case "--dist":
				dist = argv[++i] ?? "";
				break;
			case "--version":
				expectedVersion = argv[++i];
				break;
			case "--wait-ms":
				waitMs = Number(argv[++i]);
				break;
			case "--poll-ms":
				pollMs = Number(argv[++i]);
				break;
			case "--preview":
				preview = true;
				break;
			default:
				throw new Error(`unknown argument ${arg}`);
		}
	}
	if (!base) throw new Error("missing --base <url>");
	if (mode !== "staging" && mode !== "live") throw new Error("--mode must be staging or live");
	if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error("--timeout-ms must be a positive integer");
	if (!Number.isInteger(waitMs) || waitMs < 0) throw new Error("--wait-ms must be a non-negative integer");
	if (!Number.isInteger(pollMs) || pollMs < 1) throw new Error("--poll-ms must be a positive integer");
	const url = new URL(base);
	if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("--base must use http or https");
	url.hash = "";
	url.search = "";
	url.pathname = url.pathname.replace(/\/+$/, "");
	return { base: url, mode, timeoutMs, dist, expectedVersion, waitMs, pollMs, preview };
}

function endpoint(base: URL, path: string): URL {
	const url = new URL(path, base);
	if (url.origin !== base.origin) throw new Error(`smoke path escaped base origin: ${path}`);
	return url;
}

function hasHeader(response: Response, name: string, value: string): boolean {
	return (
		response.headers
			.get(name)
			?.split(",")
			.some((part) => part.trim().toLowerCase() === value.toLowerCase()) ?? false
	);
}

function contentType(response: Response): string {
	return response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() ?? "";
}

function checkRobots(response: Response, mode: Mode, path: string, errors: string[], preview = false) {
	const value = response.headers.get("x-robots-tag");
	if (
		mode === "staging" &&
		value
			?.toLowerCase()
			.split(",")
			.some((part) => part.trim() === "noindex") !== true
	) {
		errors.push(`${path}: staging response is missing X-Robots-Tag: noindex`);
	}
	if (mode === "live" && !preview && value !== null)
		errors.push(`${path}: live response has unexpected X-Robots-Tag: ${value}`);
}

async function get(
	base: URL,
	mode: Mode,
	path: string,
	timeoutMs: number,
	errors: string[],
	init: RequestInit = {},
	preview = false,
): Promise<Response | undefined> {
	try {
		const response = await fetch(endpoint(base, path), {
			...init,
			signal: AbortSignal.timeout(timeoutMs),
		});
		checkRobots(response, mode, path, errors, preview);
		return response;
	} catch (error) {
		errors.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
		return undefined;
	}
}

function expectedLinkHeaders(path: string): string[] {
	return [
		`<${markdownPath(path)}>; rel="alternate"; type="text/markdown"`,
		'</llms.txt>; rel="index"; type="text/plain"',
		'<https://doc.moq.dev/.well-known/agent-skills/index.json>; rel="related"; type="application/json"',
	];
}

function checkHeader(response: Response, path: string, name: string, expected: string, errors: string[]) {
	const actual = response.headers.get(name);
	if (actual === null || !actual.toLowerCase().includes(expected.toLowerCase())) {
		errors.push(`${path}: expected ${name}: ${expected}, got ${actual ?? "<missing>"}`);
	}
}

function checkVersion(response: Response, path: string, options: SmokeOptions, errors: string[], force = false) {
	if (options.expectedVersion && (force || workerFirst(new URL(path, options.base).pathname))) {
		const actual = response.headers.get("x-worker-version");
		if (actual !== options.expectedVersion)
			errors.push(`${path}: expected X-Worker-Version: ${options.expectedVersion}, got ${actual ?? "<missing>"}`);
	}
}

function assetPaths(html: string): string[] {
	const paths = new Set<string>();
	const attributes = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
	for (const match of html.matchAll(attributes)) {
		const raw = match[1];
		if (!raw) continue;
		let url: URL;
		try {
			url = new URL(raw, "https://moq.dev");
		} catch {
			continue;
		}
		if (url.origin !== "https://moq.dev") continue;
		if (!/^\/(?:assets|_astro)\/.+\.(?:js|mjs|wasm)$/i.test(url.pathname)) continue;
		paths.add(url.pathname);
	}
	return [...paths];
}

type Routes = {
	/** Requested once each: pages and metadata endpoints. */
	all: string[];
	/** Pages whose HTML and Markdown representations are both checked. */
	negotiated: string[];
};

/** The newest post in the built feed, as its route. */
function latestPost(dist: string): string {
	const posts = Array.from(readFileSync(join(dist, "rss.xml"), "utf8").matchAll(/<item>.*?<\/item>/gs), ([item]) => ({
		url: URL.parse(/<link>([^<]+)<\/link>/.exec(item)?.[1] ?? ""),
		date: Date.parse(/<pubDate>([^<]+)<\/pubDate>/.exec(item)?.[1] ?? ""),
	}));
	const broken = posts.some(({ url, date }) => url?.origin !== SITE || Number.isNaN(date));
	const [latest] = posts.sort((a, b) => b.date - a.date);
	if (broken || !latest?.url) throw new Error(`${join(dist, "rss.xml")}: cannot find the latest blog post`);
	return latest.url.pathname;
}

/** Every built page except older blog posts, plus the metadata endpoints. */
export function discoverRoutes(dist: string | undefined): Routes {
	const pages = dist
		? readdirSync(dist, { recursive: true, encoding: "utf8" })
				.map((name) => `/${name.replaceAll("\\", "/")}`)
				.filter((file) => file.endsWith(".html") && file !== "/404.html")
				.map(route)
				.sort()
		: [];
	if (!dist || !pages.length) return { all: [...CRITICAL_ROUTES, ...METADATA_ROUTES], negotiated: ["/"] };
	const latest = latestPost(dist);
	if (!pages.includes(latest)) throw new Error(`${dist}: the feed's latest post ${latest} was not built`);
	const checked = pages.filter((path) => path === "/blog/" || path === latest || !path.startsWith("/blog/"));
	// Ask for the post without its trailing slash, the other way readers link to it.
	return { all: [...checked, ...METADATA_ROUTES], negotiated: ["/", latest.replace(/\/$/, "")] };
}

async function checkRoutes(options: SmokeOptions, routes: string[], errors: string[]): Promise<string[]> {
	const assets = new Set<string>();
	for (const path of routes) {
		const response = await get(
			options.base,
			options.mode,
			path,
			options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			errors,
			{},
			options.preview,
		);
		if (response) checkVersion(response, path, options, errors);
		if (response?.status !== 200) errors.push(`${path}: expected HTTP 200, got ${response?.status ?? "no response"}`);
		if (response?.status === 200 && contentType(response) === HTML_CONTENT_TYPE) {
			for (const asset of assetPaths(await response.text())) assets.add(asset);
		} else if (response) {
			await response.body?.cancel();
		}
	}
	return [...assets];
}

async function checkRepresentations(options: SmokeOptions, routes: string[], errors: string[]): Promise<string[]> {
	const assets = new Set<string>();
	for (const path of routes) {
		const markdown = await get(
			options.base,
			options.mode,
			path,
			options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			errors,
			{
				headers: { Accept: "text/markdown" },
			},
			options.preview,
		);
		if (markdown) checkVersion(markdown, path, options, errors);
		if (markdown?.status !== 200)
			errors.push(`${path} Markdown: expected HTTP 200, got ${markdown?.status ?? "no response"}`);
		if (markdown && contentType(markdown) !== MARKDOWN_CONTENT_TYPE)
			errors.push(`${path} Markdown: expected ${MARKDOWN_CONTENT_TYPE}, got ${contentType(markdown) || "<missing>"}`);
		if (markdown && !hasHeader(markdown, "vary", "Accept")) errors.push(`${path} Markdown: missing Vary: Accept`);
		if (markdown) await markdown.body?.cancel();

		const html = await get(
			options.base,
			options.mode,
			path,
			options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			errors,
			{
				headers: { Accept: "text/html" },
			},
			options.preview,
		);
		if (html) checkVersion(html, path, options, errors);
		if (html?.status !== 200) errors.push(`${path} HTML: expected HTTP 200, got ${html?.status ?? "no response"}`);
		if (html && contentType(html) !== HTML_CONTENT_TYPE)
			errors.push(`${path} HTML: expected ${HTML_CONTENT_TYPE}, got ${contentType(html) || "<missing>"}`);
		if (html && !hasHeader(html, "vary", "Accept")) errors.push(`${path} HTML: missing Vary: Accept`);
		if (html) {
			for (const expected of expectedLinkHeaders(path)) checkHeader(html, path, "Link", expected, errors);
			const body = await html.text();
			if (!/<html[\s>]/i.test(body)) errors.push(`${path} HTML: response is not an HTML document`);
			for (const asset of assetPaths(body)) assets.add(asset);
		}
	}
	return [...assets];
}

async function checkVanity(options: SmokeOptions, errors: string[]) {
	for (const [path, module] of [
		["/moq?go-get=1", "moq.dev/moq"],
		["/moq-ffi?go-get=1", "moq.dev/moq-ffi"],
	] as const) {
		const response = await get(
			options.base,
			options.mode,
			path,
			options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			errors,
			{},
			options.preview,
		);
		if (response) checkVersion(response, path, options, errors);
		if (response?.status !== 200) errors.push(`${path}: expected HTTP 200, got ${response?.status ?? "no response"}`);
		if (response) {
			const body = await response.text();
			const tag = new RegExp(`<meta\\s+name=["']go-import["']\\s+content=["']${module}\\s+`, "i");
			if (!tag.test(body)) errors.push(`${path}: missing go-import meta tag for ${module}`);
		}
	}
}

async function checkMissing(options: SmokeOptions, errors: string[]) {
	for (const path of ["/__smoke-404__", "/_astro/__smoke-404__.js"]) {
		const response = await get(
			options.base,
			options.mode,
			path,
			options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			errors,
			{},
			options.preview,
		);
		if (response) checkVersion(response, path, options, errors, true);
		if (response?.status !== 404) errors.push(`${path}: expected HTTP 404, got ${response?.status ?? "no response"}`);
		if (response && contentType(response) !== HTML_CONTENT_TYPE)
			errors.push(`${path}: expected text/html, got ${contentType(response) || "<missing>"}`);
		if (response?.headers.get("cache-control")?.toLowerCase().includes("immutable"))
			errors.push(`${path}: 404 response must not be Cache-Control: immutable`);
		if (response) await response.body?.cancel();
	}
}

/** Refusals the endpoint makes before charging VOICE_RATE_LIMIT, so retries can't lock out a caller. */
async function checkVoiceToken(options: SmokeOptions, errors: string[]) {
	const path = "/voice/token";
	const post = (type: string, body: string) => ({ method: "POST", headers: { "Content-Type": type }, body });
	const probes: { status: number; init: RequestInit }[] = [
		{ status: 405, init: {} },
		{ status: 415, init: post("text/plain", "smoke") },
	];
	// Staging has no voice project. Live does, and would charge this address's quota for any JSON.
	if (options.mode === "staging") probes.push({ status: 503, init: post("application/json", "{}") });
	for (const { status, init } of probes) {
		const label = `${init.method ?? "GET"} ${path}`;
		const response = await get(
			options.base,
			options.mode,
			path,
			options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			errors,
			init,
			options.preview,
		);
		if (!response) continue;
		checkVersion(response, path, options, errors);
		const body = await response.text();
		if (response.status !== status) errors.push(`${label}: expected HTTP ${status}, got ${response.status}`);
		else if (status === 405 && response.headers.get("allow") !== "POST")
			errors.push(`${label}: expected Allow: POST, got ${response.headers.get("allow") ?? "<missing>"}`);
		else if (status === 503 && body !== '{"error":"unconfigured"}')
			errors.push(`${label}: expected {"error":"unconfigured"}, got ${body}`);
	}
}

async function checkAssets(options: SmokeOptions, paths: string[], errors: string[]) {
	for (const path of paths) {
		const response = await get(
			options.base,
			options.mode,
			path,
			options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
			errors,
			{},
			options.preview,
		);
		if (response?.status !== 200) errors.push(`${path}: expected HTTP 200, got ${response?.status ?? "no response"}`);
		const expected = /\.wasm$/i.test(path) ? "application/wasm" : "text/javascript";
		if (response && contentType(response) !== expected)
			errors.push(`${path}: expected ${expected}, got ${contentType(response) || "<missing>"}`);
		if (response) await response.body?.cancel();
	}
}

function builtAssetPaths(dist: string | undefined, errors: string[]): string[] {
	if (!dist) return [];
	const paths: string[] = [];
	for (const [directory, prefix, optional] of [
		[join(dist, "assets"), "/assets/", false],
		[join(dist, "_astro"), "/_astro/", true],
	] as const) {
		let names: string[];
		try {
			names = readdirSync(directory, { recursive: true, encoding: "utf8" })
				.filter((name) => /\.(?:js|mjs|wasm)$/i.test(name))
				.map((name) => name.replaceAll("\\", "/"));
		} catch (error) {
			if (!optional)
				errors.push(
					`${directory}: cannot inspect built Worker assets (${error instanceof Error ? error.message : String(error)})`,
				);
			continue;
		}
		for (const name of names) {
			try {
				if (statSync(join(directory, name)).isFile()) paths.push(`${prefix}${name}`);
			} catch {
				// The directory can change during a build. The request will fail loudly if it does.
			}
		}
	}
	if (!paths.some((path) => /\.(?:js|mjs)$/i.test(path)))
		errors.push(`${join(dist, "assets")}: no JavaScript assets were built`);
	if (!paths.some((path) => /\.wasm$/i.test(path)))
		errors.push(`${join(dist, "assets")}: no WebAssembly assets were built`);
	return paths;
}

async function runPass(options: SmokeOptions, routes: Routes): Promise<void> {
	const errors: string[] = [];
	const assets = new Set(await checkRoutes(options, routes.all, errors));
	for (const asset of await checkRepresentations(options, routes.negotiated, errors)) assets.add(asset);
	await checkVanity(options, errors);
	await checkMissing(options, errors);
	await checkVoiceToken(options, errors);
	for (const asset of builtAssetPaths(options.dist, errors)) assets.add(asset);
	await checkAssets(options, [...assets], errors);
	if (errors.length)
		throw new Error(`Smoke checks failed for ${options.base} (${options.mode}):\n  ${errors.join("\n  ")}`);
	console.log(`Smoke checks passed for ${options.base} (${options.mode}).`);
}

async function waitForVersion(options: SmokeOptions, deadline: number): Promise<void> {
	if (!options.expectedVersion) return;
	while (Date.now() <= deadline) {
		try {
			const response = await fetch(endpoint(options.base, "/"), {
				signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
			});
			const version = response.headers.get("x-worker-version");
			const ready = response.status === 200 && version === options.expectedVersion;
			await response.body?.cancel();
			if (ready) return;
		} catch {
			// Keep probing until the bounded deadline.
		}
		if (Date.now() >= deadline) break;
		await Bun.sleep(Math.min(options.pollMs ?? 2000, Math.max(0, deadline - Date.now())));
	}
	throw new Error(`Worker version ${options.expectedVersion} did not converge at ${options.base}`);
}

export async function runSmoke(options: SmokeOptions): Promise<void> {
	const waitMs = options.waitMs ?? 0;
	// A broken build can't converge, so read it once, before any request.
	const routes = discoverRoutes(options.dist);
	if (waitMs === 0) return runPass(options, routes);
	const deadline = Date.now() + waitMs;
	await waitForVersion(options, deadline);
	let lastError: unknown;
	do {
		try {
			await runPass(options, routes);
			return;
		} catch (error) {
			lastError = error;
			console.error(error instanceof Error ? error.message : error);
		}
		if (Date.now() >= deadline) break;
		await Bun.sleep(Math.min(options.pollMs ?? 2000, Math.max(0, deadline - Date.now())));
	} while (Date.now() < deadline);
	throw lastError ?? new Error(`Smoke checks did not converge at ${options.base}`);
}

if (import.meta.main) {
	try {
		await runSmoke(parseArgs(process.argv.slice(2)));
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
}
