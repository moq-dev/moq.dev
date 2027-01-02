import { describe, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	checkDemos,
	demoCards,
	extractLinks,
	type Fetcher,
	probeTargets,
	readInputs,
	retiredPages,
	runProbe,
	targetsFor,
} from "./check-external-links";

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

describe("demo list parity", () => {
	// Every link /demo may use for a feed entry, and lookalikes it may not.
	const pages = [
		{
			url: "https://demo.moq.dev/fleet",
			links: [
				"/fleet",
				"/fleet/",
				"https://moq.dev/fleet",
				"https://demo.moq.dev/fleet",
				"https://demo.moq.dev/fleet/",
			],
			wrong: ["/fleets", "/demo/fleet", "https://new.moq.dev/fleet", "http://demo.moq.dev/fleet"],
		},
		{
			url: "https://moq.dev/carla/",
			links: ["/carla", "/carla/", "/carla#drive", "https://moq.dev/carla"],
			wrong: ["https://demo.moq.dev/carla", "/Carla", "/"],
		},
		{
			url: "https://moq.watch/demo/tos.hang",
			links: [
				"/watch?project=demo&name=tos.hang",
				"/watch/?name=tos.hang&project=demo",
				"https://moq.watch/demo/tos.hang",
			],
			wrong: [
				"/watch",
				"/watch?name=tos.hang",
				"/watch?project=demo&name=bbb.hang",
				"/demo/tos.hang",
				"https://moq.watch/",
			],
		},
		{
			url: "https://moq.watch/demo/room%201/@me.hang",
			links: ["/watch?project=demo&name=room+1/%40me.hang", "https://moq.watch/demo/room%201/%40me.hang"],
			wrong: ["/watch?project=demo&name=room", "https://moq.watch/demo/room%201%2F@me.hang"],
		},
		{
			url: "https://moq.pub/",
			links: ["/publish", "/publish/", "https://moq.pub", "https://moq.pub/"],
			wrong: ["https://moq.pub/other", "https://new.moq.pub/"],
		},
		{
			url: "https://hang.live/",
			links: ["https://hang.live", "https://hang.live/", "https://hang.live/?from=moq.dev"],
			wrong: ["https://hang.live/room", "https://hang.live.example/", "/hang"],
		},
	].map((page, index) => ({ ...page, title: `Demo ${index}` }));
	const encode = (text: string) => text.replaceAll("&", "&amp;");
	const card = (href: string, attributes = "") => `<a class="card" href="${encode(href)}"${attributes}><b>Demo</b></a>`;
	const list = (...cards: string[]) =>
		`<main><a href="https://demo.moq.dev">all</a><div data-demo-list>${cards.join("")}</div><a href="#cli">CLI</a></main>`;
	const check = async (html: string, body: unknown, status = 200, redirects?: string) => {
		const errors = spyOn(console, "error").mockImplementation(() => {});
		const fetcher: Fetcher = async (url) => {
			expect(String(url)).toBe("https://demo.moq.dev/demos.json");
			return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
		};
		try {
			const failed = await checkDemos(
				html,
				{ fetcher },
				redirects === undefined ? undefined : retiredPages(redirects),
			).then(
				() => false,
				() => true,
			);
			const messages = errors.mock.calls.flat() as string[];
			expect(failed).toBe(messages.length > 0);
			return messages;
		} finally {
			errors.mockRestore();
		}
	};
	const missing = ({ title, url }: { title: string; url: string }) =>
		`::error::${title} (${url}) is missing from /demo`;
	const retired = (href: string) =>
		`::error::/demo links to ${new URL(href, "https://moq.dev/demo")}, retired from demo.moq.dev`;

	test("reads only the links in the demo list", () => {
		const html = list(card("/watch?project=demo&name=a"), card("/lab", " data-demo-local"));
		expect(demoCards(html).map(({ url, local }) => [url.href, local])).toEqual([
			["https://moq.dev/watch?project=demo&name=a", false],
			["https://moq.dev/lab", true],
		]);
	});

	test("accepts every form of each link and no lookalike", async () => {
		for (const page of pages) {
			for (const href of page.links) expect(await check(list(card(href)), [page]), href).toEqual([]);
			for (const href of page.wrong)
				expect(await check(list(card(href)), [page]), href).toEqual([missing(page), retired(href)]);
		}
	});

	test("names exactly the demos missing from either side", async () => {
		// Each demo is on both sides, only in the feed, only on /demo, or on neither.
		for (let state = 0; state < 4 ** pages.length; state++) {
			const side = pages.map((_, index) => Math.floor(state / 4 ** index) % 4);
			const feed = pages.filter((_, index) => side[index] < 2);
			if (!feed.length) continue;
			const cards = pages.filter((_, index) => side[index] % 2 === 0);
			expect(await check(list(...cards.map(({ links }) => card(links[0]))), feed)).toEqual([
				...pages.filter((_, index) => side[index] === 1).map(missing),
				...pages.filter((_, index) => side[index] === 2).map(({ links }) => retired(links[0])),
			]);
		}
	});

	test("lets a local demo skip the feed", async () => {
		const [fleet] = pages;
		expect(await check(list(card("/fleet"), card("/lab", " data-demo-local")), [fleet])).toEqual([]);
		expect(await check(list(card("/fleet"), card("/lab")), [fleet])).toEqual([retired("/lab")]);
		// Joining the feed later must not turn the marked card into a missing one.
		expect(await check(list(card("/fleet", " data-demo-local")), [fleet])).toEqual([]);
	});

	test("follows a retired page to its replacement", async () => {
		const [fleet, carla] = pages;
		const redirects =
			"# Fleet replaced CARLA.\n/carla /fleet 301\n/carla.md /fleet.md 301\n/old/* https://x.dev/:splat 301\n";
		const retire = (html: string, feed: unknown, rules = redirects) => check(html, feed, 200, rules);
		const html = list(card("/fleet"));
		expect(await retire(html, [fleet, carla])).toEqual([]);
		expect(await retire(html, [carla, fleet])).toEqual([]);
		// Without the redirect, or without a card for its target, the page is missing.
		expect(await check(html, [fleet, carla])).toEqual([missing(carla)]);
		expect(await retire(html, [fleet, carla], "/other /fleet 301")).toEqual([missing(carla)]);
		expect(await retire(list(), [fleet, carla])).toEqual([missing(fleet), missing(carla)]);
		// A retired page does not vouch for its replacement, and /demo must not link to it.
		expect(await retire(html, [carla])).toEqual([retired("/fleet")]);
		expect(await retire(list(card("/fleet"), card("/carla")), [fleet, carla])).toEqual([retired("/carla")]);
		// The redirect is this site's, so the same path elsewhere still needs its own card.
		const elsewhere = { title: "Elsewhere", url: "https://demo.moq.dev/carla" };
		expect(await retire(html, [fleet, elsewhere])).toEqual([missing(elsewhere)]);
	});

	test("rejects two feed entries that one card would satisfy", async () => {
		const [fleet] = pages;
		expect(await check(list(card("/fleet")), [fleet, { title: "Twin", url: "https://moq.dev/fleet/" }])).toEqual([
			"::error::https://demo.moq.dev/demos.json lists one page as both Demo 0 and Twin",
		]);
	});

	test("fails closed on a broken feed or a page without a list", async () => {
		const [fleet] = pages;
		const html = list(card("/fleet"));
		for (const [body, status, reason] of [
			[[fleet], 404, "HTTP 404"],
			[[fleet], 500, "HTTP 500"],
			["<!doctype html>", 200, "JSON"],
			["", 200, "JSON"],
			[[], 200, "nonempty array"],
			[{ demos: [fleet] }, 200, "nonempty array"],
			[[fleet, null], 200, "entry 1 has no title"],
			[[{ url: fleet.url }], 200, "entry 0 has no title"],
			[[{ title: "Fleet" }], 200, "entry 0 (Fleet) has no https URL"],
			[[{ title: "Fleet", url: "/fleet" }], 200, "entry 0 (Fleet) has no https URL"],
			[[{ title: "Fleet", url: "http://demo.moq.dev/fleet" }], 200, "entry 0 (Fleet) has no https URL"],
		] as const) {
			const errors = await check(html, body, status);
			expect(errors).toHaveLength(1);
			expect(errors[0]).toStartWith("::error::cannot compare /demo with https://demo.moq.dev/demos.json: ");
			expect(errors[0]).toContain(reason);
		}
		expect(await check(card("/fleet"), [fleet])).toEqual([missing(fleet)]);
	});

	test("keeps a hostile title on one line", async () => {
		const demo = { title: "Fleet\r\n::stop-commands::x", url: "https://demo.moq.dev/boy" };
		expect(await check(list(card("/boy")), [pages[0], demo])).toEqual([missing(pages[0])]);
		expect(await check(list(), [demo])).toEqual([
			"::error::Fleet ::stop-commands::x (https://demo.moq.dev/boy) is missing from /demo",
		]);
	});
});
