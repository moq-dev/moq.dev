import { describe, expect, test } from "bun:test";
import { workerFirst } from "../src/lib/site";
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
				return new Response(file[0], { headers: { "content-type": file[1] } });
			},
		},
	};
};

type Env = Parameters<typeof worker.fetch>[1];

const send = (url: string, env: ReturnType<typeof assets> & { NOINDEX?: boolean }, init?: RequestInit) =>
	worker.fetch(new Request(url, init), env as unknown as Env);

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

	test("answers a missing page with the 404 page", async () => {
		const env = assets();
		const res = await send("https://moq.dev/missing", env);
		expect(res.status).toBe(404);
		expect(res.headers.get("link")).toBeNull();
		expect(await res.text()).toBe("missing");
		expect(env.seen).toEqual(["/missing", "/404"]);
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
});
