#!/usr/bin/env bun
// Asserts what only the rendered HTML shows: whitespace around inline markup, and server-rendered /huh diagrams.
//
// `just ci` runs it after the build. It reads dist/ rather than starting a dev server, whose cold compile under host
// load outlasted any test timeout.

import { existsSync } from "node:fs";
import { join } from "node:path";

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
		"over TCP",
		"SENT",
		"behind live",
		"pushing every track",
		"take it online or offline",
		"long-haul copies",
		"Start=",
		"ASKS MAX AGE",
	]) {
		if (!huh.includes(drawn)) errors.push(`/huh: missing diagram text "${drawn}"`);
	}

	if (errors.length) {
		console.error(`Rendered pages are broken:\n${errors.map((e) => `  ${e}`).join("\n")}`);
		return 1;
	}
	console.log("Rendered pages OK.");
	return 0;
}

if (import.meta.main) process.exit(await main());
