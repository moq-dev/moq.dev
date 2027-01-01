// Cloudflare Worker entry. wrangler.jsonc runs it first for every page, so it can answer
// `Accept: text/markdown`; it also sees the Go vanity import paths, missing pages, and missing
// /_astro/ files, and mints /voice call tokens.

import { ticket, type VoiceEnv } from "@moq/demo-voice/worker";
import { noindex } from "../src/lib/robots";
import { markdownPath } from "../src/lib/site";
import { vanity } from "./vanity";

interface Env extends VoiceEnv {
	ASSETS: { fetch: (request: Request) => Promise<Response> };
	/** Set by wrangler.jsonc's staging env. */
	NOINDEX?: boolean;
	CF_VERSION_METADATA?: { id: string };
}

function finalize(response: Response, env: Env): Response {
	const out = noindex(response, env);
	const version = env.CF_VERSION_METADATA?.id;
	if (!version) return out;
	const result = out === response ? new Response(out.body, out) : out;
	result.headers.set("X-Worker-Version", version);
	return result;
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === "/voice/token") return finalize(await ticket(request, env), env);

		// `go get moq.dev/moq` and friends, served from a mirror repo rather than
		// by this site.
		const module = vanity(url);
		if (module) return finalize(module, env);

		// Every page has two representations, so a cache must key on `Accept`.
		const served = await page(request, env);
		const response = new Response(served.body, served);
		response.headers.append("Vary", "Accept");
		const type = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
		if (response.status === 200 && type === "text/html") {
			response.headers.append("Link", `<${markdownPath(url.pathname)}>; rel="alternate"; type="text/markdown"`);
			response.headers.append("Link", '</llms.txt>; rel="index"; type="text/plain"');
			response.headers.append(
				"Link",
				'<https://doc.moq.dev/.well-known/agent-skills/index.json>; rel="related"; type="application/json"',
			);
		}
		return finalize(response, env);
	},
};

// The page's Markdown version when the request asks for it, otherwise the asset as is.
async function page(request: Request, env: Env): Promise<Response> {
	if ((request.method === "GET" || request.method === "HEAD") && prefersMarkdown(request.headers.get("Accept") ?? "")) {
		const url = new URL(request.url);
		url.pathname = markdownPath(url.pathname);
		const response = await env.ASSETS.fetch(new Request(url, request));
		// Only a missing version falls through: a 304 revalidates the Markdown the client holds.
		if (response.status !== 404) return response;
	}

	const response = await env.ASSETS.fetch(request);
	if (response.status !== 404) return response;

	// Not `not_found_handling`, because public/_headers would apply to its response
	// and cache a missing /_astro/ file as immutable. Worker responses skip _headers.
	const method = request.method === "HEAD" ? "HEAD" : "GET";
	const missing = await env.ASSETS.fetch(new Request(new URL("/404", request.url), { method }));
	return new Response(missing.body, { status: 404, headers: missing.headers });
}

// An agent asks for Markdown by naming it, at least as high as HTML. A wildcard such as
// curl's `*/*` is no ask, so it still gets HTML.
export function prefersMarkdown(accept: string): boolean {
	const markdown = quality(accept, "text/markdown", false);
	return markdown > 0 && markdown >= quality(accept, "text/html", true);
}

// The quality an `Accept` header gives a media type: the most specific range that matches, as
// RFC 9110 orders them, or 0 when none does. Repeats of a range count at their highest. Wildcards
// count only when `wildcards` is set.
function quality(accept: string, type: string, wildcards: boolean): number {
	const [group] = type.split("/");
	let best = { rank: -1, q: 0 };
	for (const item of splitOutsideQuotes(accept, ",")) {
		const [range, ...params] = splitOutsideQuotes(item.toLowerCase(), ";").map((part) => part.trim());
		const rank = range === type ? 2 : !wildcards ? -1 : range === `${group}/*` ? 1 : range === "*/*" ? 0 : -1;
		if (rank < 0 || rank < best.rank) continue;
		const weight = params.find((p) => /^q(?:\s*=|$)/.test(p));
		const q = weight === undefined ? 1 : qualityValue(weight);
		if (rank > best.rank || q > best.q) best = { rank, q };
	}
	return best.q;
}

// A quoted parameter may contain commas, semicolons and escaped quotes (RFC 9110 section 5.6.4).
function splitOutsideQuotes(value: string, separator: string) {
	if (!value.includes('"')) return value.split(separator);
	const parts: string[] = [];
	let quoted = false;
	let start = 0;
	for (let i = 0; i < value.length; i++) {
		if (quoted && value[i] === "\\") i++;
		else if (value[i] === '"') quoted = !quoted;
		else if (!quoted && value[i] === separator) {
			parts.push(value.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(value.slice(start));
	return parts;
}

// Treat malformed weights as zero. RFC 9110 section 12.4.2 permits up to three fractional digits.
function qualityValue(weight: string): number {
	const match = /^q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.exec(weight);
	return match ? Number(match[1]) : 0;
}
