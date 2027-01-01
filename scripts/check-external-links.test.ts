import { describe, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractLinks, probeTargets, readInputs, runProbe, targetsFor } from "./check-external-links";

describe("external link targets", () => {
	test("deduplicates documentation URLs and expands redirect splats", () => {
		const urls = extractLinks([
			"https://doc.moq.dev/lib.md",
			"https://doc.moq.dev/.well-known/agent-skills/:splat",
			"https://doc.moq.dev/lib.md",
		]);
		expect(urls.map(({ url }) => url.toString())).toEqual([
			"https://doc.moq.dev/.well-known/agent-skills/index.json",
			"https://doc.moq.dev/lib.md",
		]);
	});

	test("stops at Markdown delimiters and probes each page once", () => {
		const urls = extractLinks([
			"[https://doc.moq.dev/a](https://doc.moq.dev/a#one), `https://doc.moq.dev/b`, | https://doc.moq.dev/c|",
			"<https://doc.moq.dev/a#two> https://doc.moq.dev.evil.example/d",
		]);
		expect(urls.map(({ url }) => url.pathname)).toEqual(["/a", "/b", "/c"]);
	});

	test("collects demo and bench links with their kind", () => {
		const links = extractLinks([
			'<a href="https://demo.moq.dev">demos</a> <a href="https://demo.moq.dev/fleet#cars">Fleet</a>',
			"See https://demo.moq.dev/fleet, or [bench](https://bench.moq.dev/voice/).",
			"https://demo.moq.dev.evil.example/ https://bench.moq.development/ https://other.moq.dev/",
			"/old/* https://bench.moq.dev/:splat 301",
		]);
		expect(links.map(({ url, kind }) => `${kind} ${url}`)).toEqual([
			"bench https://bench.moq.dev/index.json",
			"bench https://bench.moq.dev/voice/",
			"demo https://demo.moq.dev/",
			"demo https://demo.moq.dev/fleet",
		]);
	});

	test("uses the staging embed origins", () => {
		expect(targetsFor("staging", []).map(({ url }) => url.toString())).toEqual([
			"https://new.moq.pub/",
			"https://new.moq.watch/",
		]);
	});
});

test("reads every built page except blog posts, decoding HTML", async () => {
	const root = await mkdtemp(join(tmpdir(), "check-external-"));
	try {
		const files = {
			"public/_redirects": "/source https://doc.moq.dev/redirect 301",
			"dist/llms.txt": "https://doc.moq.dev/llms",
			"dist/index.html": '<a href="https://doc.moq.dev/home?a=1&amp;b=2">docs</a>',
			"dist/demo/index.html": "<i data-props='{&quot;url&quot;:&quot;https://doc.moq.dev/demo&quot;}'></i>",
			"dist/demo.md": "[docs](https://doc.moq.dev/markdown) https://doc.moq.dev/under\\_score",
			"dist/blog/index.html": '<a href="https:&#47;&#47;doc.moq.dev/blog">docs</a>',
			"dist/blog.md": "https://doc.moq.dev/blog-markdown",
			"dist/blog/old/index.html": "https://doc.moq.dev/frozen",
			"dist/blog/old.md": "https://doc.moq.dev/frozen-markdown",
		};
		for (const [file, text] of Object.entries(files)) {
			await mkdir(join(root, file, ".."), { recursive: true });
			await Bun.write(join(root, file), text);
		}
		const inputs = await readInputs(join(root, "dist"), join(root, "public"));
		expect(extractLinks(inputs).map(({ url }) => url.pathname + url.search)).toEqual([
			"/blog",
			"/blog-markdown",
			"/demo",
			"/home?a=1&b=2",
			"/llms",
			"/markdown",
			"/redirect",
			"/under_score",
		]);
		await rm(join(root, "dist/index.html"));
		await expect(readInputs(join(root, "dist"), join(root, "public"))).rejects.toThrow("no index.html");
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test("fails and names the kind of a dead demo or bench link", async () => {
	const contents = [
		"https://doc.moq.dev/a https://demo.moq.dev/fleet https://demo.moq.dev/stage https://bench.moq.dev/",
	];
	const probe = async (dead: string[]) => {
		const errors = spyOn(console, "error").mockImplementation(() => {});
		try {
			const outcome = await runProbe("live", contents, {
				fetcher: async (url) => new Response("", { status: dead.includes(String(url)) ? 404 : 200 }),
			}).then(
				(results) => results.length,
				(error: Error) => error.message,
			);
			return { outcome, errors: errors.mock.calls.flat() };
		} finally {
			errors.mockRestore();
		}
	};

	expect(await probe([])).toEqual({ outcome: 6, errors: [] });
	expect(await probe(["https://demo.moq.dev/stage"])).toEqual({
		outcome: "1 external link probe(s) failed",
		errors: ["::error::demo link https://demo.moq.dev/stage failed via HEAD: HTTP 404"],
	});
	expect(await probe(["https://bench.moq.dev/"])).toEqual({
		outcome: "1 external link probe(s) failed",
		errors: ["::error::bench link https://bench.moq.dev/ failed via HEAD: HTTP 404"],
	});
});

test("cancels every response body", async () => {
	for (const [head, methods] of [
		[200, ["HEAD"]],
		[404, ["HEAD"]],
		[405, ["HEAD", "GET"]],
	] as const) {
		const cancelled: string[] = [];
		await probeTargets([{ url: new URL("https://doc.moq.dev/"), kind: "doc" }], {
			fetcher: async (_url, init) => {
				const method = init?.method ?? "GET";
				const body = new ReadableStream({ cancel: () => void cancelled.push(method) });
				return new Response(body, { status: method === "HEAD" ? head : 200 });
			},
		});
		expect(cancelled, `HEAD ${head}`).toEqual([...methods]);
	}
});

test("probes with bounded concurrency and falls back from HEAD to GET", async () => {
	const targets = Array.from({ length: 5 }, (_, index) => ({
		url: new URL(`https://doc.moq.dev/${index}`),
		kind: "doc" as const,
	}));
	let active = 0;
	let maximum = 0;
	const methods: string[] = [];
	const results = await probeTargets(targets, {
		concurrency: 2,
		timeoutMs: 1000,
		fetcher: async (_url, init) => {
			active++;
			maximum = Math.max(maximum, active);
			methods.push(init?.method ?? "GET");
			await Promise.resolve();
			active--;
			return new Response("", { status: init?.method === "HEAD" ? 405 : 200 });
		},
	});

	expect(maximum).toBeLessThanOrEqual(2);
	expect(methods.filter((method) => method === "HEAD")).toHaveLength(5);
	expect(methods.filter((method) => method === "GET")).toHaveLength(5);
	expect(results.every(({ status }) => status === 200)).toBe(true);
});
