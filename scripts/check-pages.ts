#!/usr/bin/env bun
// Asserts what only the rendered HTML shows: whitespace around inline markup, server-rendered /huh diagrams, and
// each page's canonical link.
//
// `just ci` runs it after the build. It reads dist/ rather than starting a dev server, whose cold compile under host
// load outlasted any test timeout.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { SITE } from "../src/lib/site";

const DIST = "dist";

/** The built HTML for a route, failing when the build lacks it. */
function page(route: string): Response {
	const path = join(DIST, route, "index.html");
	if (!existsSync(path)) throw new Error(`no ${path}: run \`bun astro build --mode live\` first`);
	return new Response(Bun.file(path));
}

/** Every `main p` on the landing page, whitespace-collapsed. */
async function paragraphs(): Promise<string[]> {
	const found: string[] = [];
	await new HTMLRewriter()
		.on("main p", {
			element() {
				found.push("");
			},
			text({ text }) {
				found[found.length - 1] += text;
			},
		})
		.transform(page("/"))
		.text();
	return found.map((text) => text.replace(/\s+/g, " ").trim());
}

/** Every `<link rel="canonical">` href in an HTML response. */
async function canonicals(html: Response): Promise<string[]> {
	const found: string[] = [];
	await new HTMLRewriter()
		.on('link[rel="canonical"]', {
			element(link) {
				found.push(link.getAttribute("href") ?? "");
			},
		})
		.transform(html)
		.text();
	return found;
}

/** Each live page names its own moq.dev URL as canonical, and the 404 page, served at every missing path, names none. */
async function checkCanonicals(errors: string[]) {
	const glob = new Bun.Glob("**/index.html");
	for await (const path of glob.scan(DIST)) {
		const route = `/${path.replace(/index\.html$/, "")}`;
		const want = `${SITE}${route}`;
		const got = await canonicals(page(route));
		if (got.length !== 1 || got[0] !== want)
			errors.push(`${route}: canonical ${JSON.stringify(got)}, want ["${want}"]`);
	}

	const missing = await canonicals(new Response(Bun.file(join(DIST, "404.html"))));
	if (missing.length) errors.push(`/404.html: canonical ${JSON.stringify(missing)}, want none`);
}

async function main(): Promise<number> {
	const errors: string[] = [];

	const standards =
		"Build first, argue later. MoQ is being standardized by the IETF as a new RFC. We ship moq-lite today: a forwards-compatible subset of moq-transport that works with any MoQ CDN.";
	if (!(await paragraphs()).includes(standards)) errors.push(`/: no paragraph reads "${standards}"`);

	// Each diagram renders on the server, pre-seeded, so a crash in one shows up here rather than as a blank card.
	const huh = await page("/huh").text();
	for (const id of ["quic", "congestion", "groups", "tracks", "discovery", "routing", "timestamps", "max-age", "why"]) {
		if (!huh.includes(`id="${id}"`)) errors.push(`/huh: missing section id="${id}"`);
	}
	for (const drawn of [
		"one ordered byte stream",
		"Drag a playhead to add delay",
		"oldest frame first",
		"Unsubscribe everyone",
		"take it online or offline",
		"long-haul links",
		"start = ",
		"publisher max age",
	]) {
		if (!huh.includes(drawn)) errors.push(`/huh: missing diagram text "${drawn}"`);
	}

	await checkCanonicals(errors);

	if (errors.length) {
		console.error(`Rendered pages are broken:\n${errors.map((e) => `  ${e}`).join("\n")}`);
		return 1;
	}
	console.log("Rendered pages OK.");
	return 0;
}

if (import.meta.main) process.exit(await main());
