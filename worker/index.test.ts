import { describe, expect, test } from "bun:test";
import { markdownPath, workerFirst } from "../src/lib/site";
import worker, { prefersMarkdown } from "./index";

/** A stand-in for the static assets: the pages and Markdown versions below, recording what the Worker asked for. */
const assets = () => {
	const files: Record<string, [string, string]> = {
		"/": ["<h1>home</h1>", "text/html; charset=utf-8"],
		"/index.md": ["# home", "text/markdown"],
		"/blog/": ["<h1>blog</h1>", "text/html"],
		"/blog.md": ["# blog", "text/markdown"],
		"/404": ["missing", "text/html"],
		"/huh/": ["<h1>no markdown</h1>", "text/html"],
	};
	const seen: string[] = [];
	return {
		seen,
		ASSETS: {
			fetch: async (request: Request) => {
				const { pathname } = new URL(request.url);
				seen.push(pathname);
				const file = files[pathname];
				if (!file) return new Response("not found", { status: 404 });
				return new Response(request.method === "HEAD" ? null : file[0], { headers: { "content-type": file[1] } });
			},
		},
	};
};

type Env = Parameters<typeof worker.fetch>[1];

const send = (
	url: string,
	env: ReturnType<typeof assets> & { NOINDEX?: boolean; CF_VERSION_METADATA?: { id: string } },
	init?: RequestInit,
) => worker.fetch(new Request(url, init), env as unknown as Env);

const markdown = { headers: { Accept: "text/markdown" } };

describe("fetch", () => {
	test("rejects non-JSON voice token requests", async () => {
		const res = await send("https://moq.dev/voice/token", assets(), {
			method: "POST",
			headers: { "Content-Type": "text/plain" },
			body: "challenge",
		});
		expect(res.status).toBe(415);
	});

	test("rejects an unconfigured voice token endpoint", async () => {
		const res = await send("https://moq.dev/voice/token", assets(), {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{}",
		});
		expect(res.status).toBe(503);
		expect(await res.json()).toEqual({ error: "unconfigured" });
	});

	test("serves a vanity import path", async () => {
		const env = assets();
		const res = await send("https://moq.dev/moq?go-get=1", env);
		expect(await res.text()).toContain('content="moq.dev/moq git https://github.com/moq-dev/moq-go"');
		expect(env.seen).toEqual([]);
	});
	test("stamps Worker responses when version metadata is present", async () => {
		const env = { ...assets(), CF_VERSION_METADATA: { id: "version-123" } };
		for (const url of ["https://moq.dev/", "https://moq.dev/moq?go-get=1", "https://moq.dev/missing"]) {
			const res = await send(url, env);
			expect(res.headers.get("x-worker-version")).toBe("version-123");
		}
	});
	test("leaves responses unstamped without a version ID", async () => {
		for (const metadata of [undefined, { id: "" }]) {
			const res = await send("https://moq.dev/", { ...assets(), CF_VERSION_METADATA: metadata });
			expect(res.headers.get("x-worker-version")).toBeNull();
		}
	});

	test("answers a missing page with the 404 page", async () => {
		const env = assets();
		const res = await send("https://moq.dev/missing", env);
		expect(res.status).toBe(404);
		expect(res.headers.get("link")).toBeNull();
		expect(await res.text()).toBe("missing");
		expect(env.seen).toEqual(["/missing", "/404"]);
	});

	test("answers HEAD for a missing page without a body", async () => {
		for (const init of [{ method: "HEAD" }, { method: "HEAD", ...markdown }]) {
			const res = await send("https://moq.dev/missing", assets(), init);
			expect(res.status).toBe(404);
			expect(res.headers.get("content-type")).toBe("text/html");
			expect(await res.text()).toBe("");
		}
	});

	test("finalizes every voice token refusal", async () => {
		const json = { "Content-Type": "application/json" };
		const requests: [number, RequestInit][] = [
			[405, {}],
			[415, { method: "POST", body: "challenge" }],
			[503, { method: "POST", headers: json, body: "{}" }],
		];
		for (const [status, init] of requests) {
			for (const NOINDEX of [false, true]) {
				const env = { ...assets(), NOINDEX, CF_VERSION_METADATA: { id: "version-123" } };
				const res = await send("https://moq.dev/voice/token", env, init);
				expect(res.status).toBe(status);
				expect(res.headers.get("allow")).toBe(status === 405 ? "POST" : null);
				expect(res.headers.get("x-worker-version")).toBe("version-123");
				expect(res.headers.get("x-robots-tag")).toBe(NOINDEX ? "noindex" : null);
			}
		}
	});

	test("serves HTML by default", async () => {
		for (const accept of [undefined, "*/*", "text/html,application/xhtml+xml,*/*;q=0.8"]) {
			const res = await send("https://moq.dev/blog/", assets(), accept ? { headers: { Accept: accept } } : undefined);
			expect(await res.text()).toBe("<h1>blog</h1>");
			expect(res.headers.get("vary")).toBe("Accept");
		}
	});

	test("links HTML to its Markdown, the index, and the canonical skill catalog, even on staging", async () => {
		for (const [path, md] of [
			["/", "/index.md"],
			["/blog/?from=home", "/blog.md"],
		]) {
			for (const NOINDEX of [false, true]) {
				const res = await send(`https://moq.dev${path}`, { ...assets(), NOINDEX });
				expect(res.headers.get("link")?.split(", ")).toEqual([
					`<${md}>; rel="alternate"; type="text/markdown"`,
					'</llms.txt>; rel="index"; type="text/plain"',
					'<https://doc.moq.dev/.well-known/agent-skills/index.json>; rel="related"; type="application/json"',
				]);
				expect(res.headers.get("x-robots-tag")).toBe(NOINDEX ? "noindex" : null);
			}
		}
	});

	test("serves Markdown to a request asking for it", async () => {
		for (const path of ["/blog/", "/blog"]) {
			const res = await send(`https://moq.dev${path}`, assets(), markdown);
			expect(res.headers.get("content-type")).toBe("text/markdown");
			expect(res.headers.get("link")).toBeNull();
			expect(await res.text()).toBe("# blog");
			expect(res.headers.get("vary")).toBe("Accept");
		}
		expect(await (await send("https://moq.dev/", assets(), markdown)).text()).toBe("# home");
	});

	test("falls back to HTML for a page without Markdown", async () => {
		const res = await send("https://moq.dev/huh/", assets(), markdown);
		expect(await res.text()).toBe("<h1>no markdown</h1>");
	});

	test("marks every response noindex on staging only", async () => {
		const requests: [string, RequestInit?][] = [
			["https://moq.dev/"],
			["https://moq.dev/blog/", markdown],
			["https://moq.dev/missing"],
			["https://moq.dev/moq?go-get=1"],
		];
		for (const [url, init] of requests) {
			const live = await send(url, assets(), init);
			expect(live.headers.get("x-robots-tag")).toBeNull();
			const staging = await send(url, { ...assets(), NOINDEX: true }, init);
			expect(staging.headers.get("x-robots-tag")).toBe("noindex");
			expect(staging.status).toBe(live.status);
			expect(await staging.text()).toBe(await live.text());
		}
	});

	test("serves Markdown only to reads", async () => {
		const env = assets();
		await send("https://moq.dev/blog/", env, { method: "POST", ...markdown });
		expect(env.seen).toEqual(["/blog/"]);
	});
});

describe("prefersMarkdown", () => {
	test("needs Markdown named, at least as high as HTML", () => {
		expect(prefersMarkdown("text/markdown")).toBe(true);
		expect(prefersMarkdown("text/markdown, text/html;q=0.9")).toBe(true);
		expect(prefersMarkdown("text/markdown ;q=1, text/html;q=0.5")).toBe(true);
		expect(prefersMarkdown("text/html, text/markdown")).toBe(true);
		expect(prefersMarkdown("text/markdown;q=0.5, text/html")).toBe(false);
		expect(prefersMarkdown("text/markdown;q=0, */*")).toBe(false);
		expect(prefersMarkdown("text/*")).toBe(false);
		expect(prefersMarkdown("*/*")).toBe(false);
		expect(prefersMarkdown("")).toBe(false);
		expect(prefersMarkdown("text/html")).toBe(false);
		expect(prefersMarkdown("application/json")).toBe(false);
	});

	test("counts a repeated range at its highest quality", () => {
		expect(prefersMarkdown("text/markdown;q=0, text/markdown")).toBe(true);
		expect(prefersMarkdown("text/markdown, text/markdown;q=0")).toBe(true);
		expect(prefersMarkdown("text/markdown;q=0.5, text/html;q=0.1, text/html")).toBe(false);
		expect(prefersMarkdown("text/markdown;q=0.5, */*;q=0.1, */*")).toBe(false);
	});

	test("honors qvalues outside quoted parameters and counts malformed weights as zero", () => {
		const cases: [string, boolean][] = [
			["TEXT/MARKDOWN; charset=utf-8; q=0.5, text/html;Q=0.4", true],
			["text/markdown;q=0.000, text/html;q=0", false],
			["text/markdown;q=1.000, text/html;q=1", true],
			['text/markdown;profile="a,b";q=0, text/html', false],
			['text/markdown;profile="x\\";q=0;y";q=1, text/html', true],
			['text/plain;profile="a,text/markdown,b", */*', false],
			["text/markdown; q = 0, text/html", false],
			["text/markdown;q=0.1, text/html;q=.9", true],
			["text/markdown;q=0.4, */*, text/*;q=0.3", true],
			["text/markdown;q=0.4, text/html;q=0.5, text/*;q=0", false],
		];
		for (const [accept, expected] of cases) expect(prefersMarkdown(accept), accept).toBe(expected);
		for (const q of ["q", "q=", "q=bad", "q=2", "q=.5", "q=1.001", "q=0.0001", "q=1e0", "q=-1"]) {
			expect(prefersMarkdown(`text/markdown;${q}`), q).toBe(false);
		}
	});

	test("matches the most specific declared preference across seeded Accept headers", () => {
		let seed = 0x5eed_9110;
		const choose = <T>(items: readonly T[]) => {
			seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
			return items[Math.floor((seed / 2 ** 32) * items.length)];
		};
		// Keep the RFC 9110 weights in thousandths before rendering any syntax.
		const weights = [
			["", 1000],
			["q=0", 0],
			["Q=0.000", 0],
			["q=0.125", 125],
			["q=0.5", 500],
			["Q=1", 1000],
			["q=1.000", 1000],
			["q=2", 0],
			["q=.5", 0],
			["q=bad", 0],
		] as const;
		for (let round = 0; round < 500; round++) {
			const entries = Array.from({ length: choose([1, 2, 3, 4, 5]) }, () => {
				const type = choose(["text/markdown", "text/html", "text/*", "*/*", "application/json"]);
				const [weight, q] = choose(weights);
				const range = choose([type, type.toUpperCase(), type.replace("text", "TeXt")]);
				const param = choose(["", "; charset=utf-8", ';profile="a,b;q=0"', ";CHARSET=UTF-8"]);
				const suffix = weight ? choose([";", " ; ", ";\t"]) + weight : "";
				return { type, q, header: range + param + suffix };
			});

			// Exact matches override text/* and then */*. Keep the highest of equal specificity.
			const highest = (type: string) =>
				entries
					.filter((entry) => entry.type === type)
					.map((entry) => entry.q)
					.sort((a, b) => b - a)
					.at(0);
			const md = highest("text/markdown") ?? 0;
			const html = highest("text/html") ?? highest("text/*") ?? highest("*/*") ?? 0;
			const accept = entries.map((entry) => entry.header).join(choose([",", ", ", " , ", "\t,\t"]));
			expect(prefersMarkdown(accept), accept).toBe(md > 0 && md >= html);
		}
	});
});

describe("markdownPath", () => {
	test("names a page's Markdown version", () => {
		for (const [path, md] of [
			["/", "/index.md"],
			["/blog", "/blog.md"],
			["/blog/rind/", "/blog/rind.md"],
			["///", "/index.md"],
			["//blog//", "/blog.md"],
		]) {
			expect(markdownPath(path), path).toBe(md);
		}
	});

	test("stays on this host and ignores repeated slashes across seeded paths", () => {
		let seed = 0x5eed_0a11;
		const below = (limit: number) => {
			seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
			return Math.floor((seed / 2 ** 32) * limit);
		};
		const names = ["blog", "rind", "evil.example", "a%2Fb", "%5C", "%C3%A9", "x:y", "@"];
		for (let round = 0; round < 1000; round++) {
			const parts = Array.from({ length: below(5) }, () => names[below(names.length)]);
			const slashes = () => "/".repeat(1 + below(4));
			const path = parts.map((part) => slashes() + part).join("") + (parts.length && below(2) ? "" : slashes());
			const md = markdownPath(path);
			expect(md, path).toBe(parts.length ? `/${parts.join("/")}.md` : "/index.md");
			expect(new URL(md, "https://moq.dev").href, path).toBe(`https://moq.dev${md}`);
		}
	});
});

describe("run_worker_first", () => {
	test("wrangler.jsonc runs the Worker first for the paths workerFirst names", async () => {
		const config = Bun.JSONC.parse(await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text());
		const patterns = (config as { assets: { run_worker_first: string[] } }).assets.run_worker_first;

		// Cloudflare's rules: a `*` matches across slashes, and a `!` pattern beats every other.
		const matches = (pattern: string, path: string) =>
			new RegExp(`^${pattern.split("*").map(RegExp.escape).join(".*")}$`).test(path);
		const first = (path: string) =>
			!patterns.some((p) => p.startsWith("!") && matches(p.slice(1), path)) &&
			patterns.some((p) => !p.startsWith("!") && matches(p, path));

		const paths = ["/", "/404.html", "/_astro/main.js", "/_astro/missing", "/1", "/Blog", "/-", "/.well-known/x"];
		for (const letter of "abcdefghijklmnopqrstuvwxyz") {
			paths.push(`/${letter}`, `/${letter}x/y/`, `/${letter}.md`, `/${letter}x/y.png`, `/${letter}x.y/z`);
		}
		for (const path of paths) expect([path, first(path)]).toEqual([path, workerFirst(path)]);
	});
	test("binds version metadata in every Wrangler environment", async () => {
		const config = Bun.JSONC.parse(await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text()) as {
			version_metadata?: { binding?: string };
			env?: Record<string, { version_metadata?: { binding?: string } }>;
		};
		expect(config.version_metadata?.binding).toBe("CF_VERSION_METADATA");
		expect(config.env?.staging.version_metadata?.binding).toBe("CF_VERSION_METADATA");
		expect(config.env?.live.version_metadata?.binding).toBe("CF_VERSION_METADATA");
	});
});
