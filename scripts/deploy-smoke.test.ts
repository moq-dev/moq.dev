import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONCURRENCY, discoverRoutes, type Mode, parseArgs, runSmoke, type SmokeOptions } from "./deploy-smoke";

const servers: ReturnType<typeof Bun.serve>[] = [];
const directories: string[] = [];

afterEach(async () => {
	for (const server of servers.splice(0)) server.stop(true);
	for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true });
});

async function dist() {
	const directory = await mkdtemp(join(tmpdir(), "deploy-smoke-"));
	directories.push(directory);
	await mkdir(join(directory, "assets"));
	await mkdir(join(directory, "_astro"));
	await writeFile(join(directory, "assets", "main.js"), "export {};");
	await writeFile(join(directory, "assets", "main.wasm"), "wasm");
	await writeFile(join(directory, "_astro", "lazy.js"), "export {};");
	for (const page of [
		"404.html",
		...["", "robotics", "blog", "blog/old", "blog/new"].map((p) => join(p, "index.html")),
	]) {
		await mkdir(join(directory, page, ".."), { recursive: true });
		await writeFile(join(directory, page), "<html></html>");
	}
	await writeFile(join(directory, "rss.xml"), feed(["old", "2026-01-02"], ["new", "2026-12-31"]));
	return directory;
}

function feed(...posts: [slug: string, date: string][]) {
	const items = posts.map(
		([slug, date]) =>
			`<item><link>https://moq.dev/blog/${slug}/</link><pubDate>${new Date(date).toUTCString()}</pubDate></item>`,
	);
	return `<rss><channel><link>https://moq.dev/</link>${items.join("")}</channel></rss>`;
}

const METADATA = ["/llms.txt", "/llms-full.txt", "/blog.json", "/sitemap.xml", "/rss.xml", "/layout/og.png"];

type Origin = {
	version: string | null;
	newAssets: boolean;
	flipAfter?: number;
	noindex?: boolean;
	/** Paths this deployment lacks. */
	missing?: string[];
	/** Replaces the voice endpoint's answer. */
	voice?: (status: number, headers: Headers) => Response;
	/** Another isolate still runs the old version and answers each path's first `requests` requests. */
	stale?: { requests: number; lacks: string[]; except?: string[] };
	/** Changes the finished answer. */
	fault?: (path: string, response: Response) => Response | Promise<Response>;
	/** Every request seen, as `METHOD path type`. */
	seen?: string[];
};

function origin(state: Origin) {
	let requests = 0;
	const hits = new Map<string, number>();
	const server = Bun.serve({
		port: 0,
		async fetch(request) {
			const { pathname } = new URL(request.url);
			const hit = (hits.get(pathname) ?? 0) + 1;
			hits.set(pathname, hit);
			const { stale } = state;
			if (stale && hit <= stale.requests && !stale.except?.includes(pathname))
				return respond(request, { ...state, version: "old", missing: stale.lacks });
			const response = respond(request, state);
			return state.fault ? state.fault(pathname, response) : response;
		},
	});
	function respond(request: Request, state: Origin) {
		requests++;
		if (state.flipAfter && requests >= state.flipAfter) {
			state.version = "new";
			state.newAssets = true;
		}
		const url = new URL(request.url);
		const headers = new Headers({ "content-type": "text/html" });
		const type = request.headers.get("content-type");
		state.seen?.push([request.method, url.pathname, type].filter(Boolean).join(" "));
		const worker =
			!METADATA.includes(url.pathname) && !url.pathname.startsWith("/assets/") && !url.pathname.startsWith("/_astro/");
		if ((worker || url.pathname === "/__smoke-404__" || url.pathname === "/_astro/__smoke-404__.js") && state.version)
			headers.set("x-worker-version", state.version);
		if (state.noindex) headers.set("x-robots-tag", "noindex");
		if (state.missing?.includes(url.pathname)) return new Response("missing", { status: 404, headers });
		if (url.pathname === "/voice/token") {
			const status = request.method !== "POST" ? 405 : type !== "application/json" ? 415 : 503;
			if (status === 405) headers.set("allow", "POST");
			if (state.voice) return state.voice(status, headers);
			return new Response(status === 503 ? '{"error":"unconfigured"}' : null, { status, headers });
		}
		if (url.pathname === "/__smoke-404__" || url.pathname === "/_astro/__smoke-404__.js")
			return new Response("missing", { status: 404, headers });
		if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/_astro/")) {
			const available = state.newAssets || !url.pathname.includes("lazy");
			if (!available) return new Response("missing", { status: 404, headers });
			headers.set("content-type", /\.wasm$/i.test(url.pathname) ? "application/wasm" : "text/javascript");
			return new Response("asset", { headers });
		}
		if (url.pathname === "/moq" || url.pathname === "/moq-ffi")
			return new Response(
				`<meta name="go-import" content="moq.dev/${url.pathname.slice(1)} git https://github.com/moq-dev/moq-go">`,
				{ headers },
			);
		if (url.pathname === "/__smoke-404__" || url.pathname === "/_astro/__smoke-404__.js")
			return new Response("missing", { status: 404, headers });
		if (request.headers.get("accept")?.includes("text/markdown")) {
			headers.set("content-type", "text/markdown");
			headers.set("vary", "Accept");
			return new Response("# page", { headers });
		}
		if (["/", "/blog/new"].includes(url.pathname)) {
			headers.set("vary", "Accept");
			headers.append(
				"link",
				`<${url.pathname === "/" ? "/index" : url.pathname}.md>; rel="alternate"; type="text/markdown"`,
			);
			headers.append("link", '</llms.txt>; rel="index"; type="text/plain"');
			headers.append(
				"link",
				'<https://doc.moq.dev/.well-known/agent-skills/index.json>; rel="related"; type="application/json"',
			);
		}
		if (["/llms.txt", "/llms-full.txt", "/blog.json", "/sitemap.xml", "/rss.xml"].includes(url.pathname)) {
			headers.set("content-type", "text/plain");
			return new Response("static", { headers });
		}
		return new Response("<html><body>page</body></html>", {
			status: url.pathname === "/missing" ? 404 : 200,
			headers,
		});
	}
	servers.push(server);
	return `http://127.0.0.1:${server.port}`;
}

function options(base: string, directory: string, extra: Partial<SmokeOptions> = {}): SmokeOptions {
	return { base: new URL(base), mode: "live" as Mode, dist: directory, timeoutMs: 1000, pollMs: 10, ...extra };
}

describe("deploy smoke routes", () => {
	test("finds every page and the newest post in the build", async () => {
		const directory = await dist();
		expect(discoverRoutes(directory)).toEqual({
			all: ["/", "/blog/", "/blog/new/", "/robotics/", ...METADATA],
			negotiated: ["/", "/blog/new"],
		});
		await mkdir(join(directory, "fleet"));
		await writeFile(join(directory, "fleet", "index.html"), "<html></html>");
		expect(discoverRoutes(directory).all).toContain("/fleet/");
	});

	test("checks the home page and blog index without a build", async () => {
		const empty = await mkdtemp(join(tmpdir(), "deploy-smoke-"));
		directories.push(empty);
		for (const directory of [undefined, "", empty]) {
			expect(discoverRoutes(directory)).toEqual({ all: ["/", "/blog/", ...METADATA], negotiated: ["/"] });
		}
	});

	test("rejects a feed that doesn't name a built post", async () => {
		const directory = await dist();
		for (const [xml, error] of [
			[feed(), "latest blog post"],
			[feed(["new", "2026-12-31"]).replace("moq.dev/blog", "evil.example/blog"), "latest blog post"],
			[feed(["new", "2026-12-31"]).replace(/<pubDate>[^<]*/, "<pubDate>soon"), "latest blog post"],
			[feed(["new", "2026-12-30"], ["unbuilt", "2026-12-31"]), "/blog/unbuilt/ was not built"],
		]) {
			await writeFile(join(directory, "rss.xml"), xml);
			expect(() => discoverRoutes(directory), xml).toThrow(error);
		}
	});

	test("fails when a built page or endpoint is missing from the deployment", async () => {
		const directory = await dist();
		for (const path of ["/robotics/", "/blog/new/", "/rss.xml"]) {
			const base = origin({ version: "new", newAssets: true, missing: [path] });
			await expect(runSmoke(options(base, directory)), path).rejects.toThrow(`${path}: expected HTTP 200, got 404`);
		}
	});

	test("accepts uppercase WebAssembly extensions", async () => {
		const directory = await dist();
		await writeFile(join(directory, "assets", "UPPER.WASM"), "wasm");
		await runSmoke(options(origin({ version: "new", newAssets: true }), directory));
	});
});

describe("voice token smoke", () => {
	const voice = (seen: string[]) => seen.filter((request) => request.includes("/voice/token"));
	const refusals = ["GET /voice/token", "POST /voice/token text/plain"];

	test("never sends live a request that charges the rate limit", async () => {
		const directory = await dist();
		for (const preview of [false, true]) {
			const seen: string[] = [];
			const base = origin({ version: "new", newAssets: true, seen });
			await runSmoke(options(base, directory, { expectedVersion: "new", preview }));
			expect(voice(seen)).toEqual(refusals);
		}
	});

	test("expects staging to be unconfigured", async () => {
		const directory = await dist();
		const seen: string[] = [];
		const base = origin({ version: "new", newAssets: true, noindex: true, seen });
		await runSmoke(options(base, directory, { mode: "staging", expectedVersion: "new" }));
		expect(voice(seen)).toEqual([...refusals, "POST /voice/token application/json"]);
	});

	test("rejects each wrong answer", async () => {
		const directory = await dist();
		const faults: [string, NonNullable<Origin["voice"]>][] = [
			["GET /voice/token: expected HTTP 405, got 200", (_, headers) => new Response("ok", { headers })],
			[
				"expected Allow: POST",
				(status, headers) => {
					headers.delete("allow");
					return new Response(null, { status, headers });
				},
			],
			["POST /voice/token: expected HTTP 415, got 405", (_, headers) => new Response(null, { status: 405, headers })],
			[
				'expected {"error":"unconfigured"}',
				(status, headers) => new Response('{"error":"challenge"}', { status, headers }),
			],
			[
				"/voice/token: expected X-Worker-Version: new",
				(status, headers) => {
					headers.delete("x-worker-version");
					return new Response(null, { status, headers });
				},
			],
			[
				"/voice/token: staging response is missing X-Robots-Tag",
				(status, headers) => {
					headers.delete("x-robots-tag");
					return new Response(null, { status, headers });
				},
			],
		];
		for (const [error, answer] of faults) {
			const base = origin({ version: "new", newAssets: true, noindex: true, voice: answer });
			const run = runSmoke(options(base, directory, { mode: "staging", expectedVersion: "new" }));
			await expect(run, error).rejects.toThrow(error);
		}
	});
});

describe("deploy smoke convergence", () => {
	test("rejects stale Worker versions", async () => {
		const directory = await dist();
		const base = origin({ version: "old", newAssets: true });
		await expect(runSmoke(options(base, directory, { expectedVersion: "new" }))).rejects.toThrow("X-Worker-Version");
	});

	test("waits for Worker and asset layers to converge", async () => {
		const directory = await dist();
		const base = origin({ version: "old", newAssets: false, flipAfter: 8 });
		await runSmoke(options(base, directory, { expectedVersion: "new", waitMs: 250 }));
	});

	test("waits out stale isolates that lack the new pages and assets", async () => {
		const directory = await dist();
		const seen: string[] = [];
		const lacks = ["/blog/new/", "/blog/new", "/_astro/lazy.js"];
		// The home page reaches an updated isolate at once, which used to end the wait for convergence.
		const stale = { requests: 7, lacks, except: ["/"] };
		const base = origin({ version: "new", newAssets: true, seen, stale });
		await runSmoke(options(base, directory, { expectedVersion: "new", waitMs: 5000 }));
		expect(seen.filter((request) => request === "GET /_astro/lazy.js")).toHaveLength(8);

		// Nothing above passes without the wait.
		const unready = origin({ version: "new", newAssets: true, stale });
		const run = runSmoke(options(unready, directory, { expectedVersion: "new" }));
		await expect(run).rejects.toThrow("/blog/new/: expected HTTP 200, got 404");
	});

	test("rejects each persistent regression only once the budget is spent", async () => {
		const directory = await dist();
		const change = (path: string, edit: (response: Response) => Response) => (at: string, response: Response) =>
			at === path ? edit(response) : response;
		const header = (path: string, name: string, value?: string) =>
			change(path, (response) => {
				if (value) response.headers.set(name, value);
				else response.headers.delete(name);
				return response;
			});
		const faults: [error: string, state: Partial<Origin>][] = [
			[
				"/robotics/: expected HTTP 200, got 500",
				{ fault: change("/robotics/", () => new Response("", { status: 500 })) },
			],
			["/_astro/lazy.js: expected text/javascript", { fault: header("/_astro/lazy.js", "content-type", "text/html") }],
			["/rss.xml: staging response is missing X-Robots-Tag", { fault: header("/rss.xml", "x-robots-tag") }],
			[
				"/robotics/: expected X-Worker-Version: new, got old",
				{ fault: header("/robotics/", "x-worker-version", "old") },
			],
			["/blog/new/: expected HTTP 200, got 404", { missing: ["/blog/new/"] }],
			["/_astro/lazy.js: expected HTTP 200, got 404", { newAssets: false }],
		];
		for (const [error, state] of faults) {
			const base = origin({ version: "new", newAssets: true, noindex: true, ...state });
			const started = Date.now();
			const run = runSmoke(options(base, directory, { mode: "staging", expectedVersion: "new", waitMs: 50 }));
			await expect(run, error).rejects.toThrow(error);
			expect(Date.now() - started, error).toBeGreaterThanOrEqual(50);
		}
	});

	test("exits nonzero, which rolls back, and reports the last failure once", async () => {
		const directory = await dist();
		const fault = (path: string, response: Response) =>
			path === "/robotics/" ? new Response("", { status: 500, headers: response.headers }) : response;
		const base = origin({ version: "new", newAssets: true, fault });
		const args = ["--base", base, "--mode", "live", "--dist", directory, "--version", "new"];
		const run = async (...extra: string[]) => {
			const child = Bun.spawn([process.execPath, join(import.meta.dir, "deploy-smoke.ts"), ...args, ...extra], {
				stdout: "ignore",
				stderr: "pipe",
			});
			const output = await new Response(child.stderr).text();
			return { code: await child.exited, failures: output.match(/got 500/g)?.length, output };
		};
		expect(await run()).toMatchObject({ code: 1, failures: 1 });
		const waited = await run("--wait-ms", "60", "--poll-ms", "20");
		expect(waited.code).toBe(1);
		// Every retry announces itself, and only the last failure has none.
		expect(waited.failures).toBe((waited.output.match(/Retrying/g)?.length ?? 0) + 1);
	});

	test("fills its concurrency bound without exceeding it", async () => {
		const directory = await dist();
		let active = 0;
		let maximum = 0;
		const full = Promise.withResolvers<void>();
		const fault = async (_path: string, response: Response) => {
			maximum = Math.max(maximum, ++active);
			if (active === CONCURRENCY) full.resolve();
			// Holds the first requests until the bound is reached, then lets any excess arrive.
			await full.promise;
			await Bun.sleep(2);
			active--;
			return response;
		};
		const base = origin({ version: "new", newAssets: true, fault });
		await runSmoke(options(base, directory, { expectedVersion: "new" }));
		expect(maximum).toBe(CONCURRENCY);
	});

	test("reports an unreadable body with its path, beside the other failures", async () => {
		const directory = await dist();
		const fault = (path: string, response: Response) => {
			if (path === "/robotics/") response.headers.set("content-encoding", "gzip");
			return response;
		};
		const base = origin({ version: "new", newAssets: true, fault, missing: ["/rss.xml"] });
		const error = await runSmoke(options(base, directory)).catch(String);
		expect(error).toContain("\n  /robotics/: ");
		expect(error).toContain("\n  /rss.xml: expected HTTP 200, got 404");
	});

	test("rejects persistent failure after the budget", async () => {
		const directory = await dist();
		const base = origin({ version: "old", newAssets: false });
		await expect(runSmoke(options(base, directory, { expectedVersion: "new", waitMs: 50 }))).rejects.toThrow();
	});

	test("does not require version headers on static asset bypasses", async () => {
		const directory = await dist();
		const base = origin({ version: "new", newAssets: true });
		await runSmoke(options(base, directory, { expectedVersion: "new" }));
	});

	test("single-shot mode does not retry", async () => {
		const directory = await dist();
		const base = origin({ version: "old", newAssets: false, flipAfter: 2 });
		const started = Date.now();
		await expect(runSmoke(options(base, directory, { expectedVersion: "new", waitMs: 0 }))).rejects.toThrow();
		expect(Date.now() - started).toBeLessThan(100);
	});

	test("allows noindex on Worker preview smoke", async () => {
		const directory = await dist();
		const base = origin({ version: "new", newAssets: true, noindex: true });
		await runSmoke({ ...options(base, directory, { expectedVersion: "new" }), preview: true });
		expect(parseArgs(["--base", base, "--mode", "live", "--preview"]).preview).toBe(true);
	});
});
