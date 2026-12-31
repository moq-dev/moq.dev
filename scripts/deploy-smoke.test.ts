import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Mode, parseArgs, runSmoke, type SmokeOptions } from "./deploy-smoke";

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
	return directory;
}

function origin(state: { version: string | null; newAssets: boolean; flipAfter?: number; noindex?: boolean }) {
	let requests = 0;
	const server = Bun.serve({
		port: 0,
		fetch(request) {
			requests++;
			if (state.flipAfter && requests >= state.flipAfter) {
				state.version = "new";
				state.newAssets = true;
			}
			const url = new URL(request.url);
			const headers = new Headers({ "content-type": "text/html" });
			const worker =
				!["/llms.txt", "/llms-full.txt", "/blog.json", "/sitemap.xml", "/rss.xml", "/layout/og.png"].includes(
					url.pathname,
				) &&
				!url.pathname.startsWith("/assets/") &&
				!url.pathname.startsWith("/_astro/");
			if ((worker || url.pathname === "/__smoke-404__" || url.pathname === "/_astro/__smoke-404__.js") && state.version)
				headers.set("x-worker-version", state.version);
			if (state.noindex) headers.set("x-robots-tag", "noindex");
			if (url.pathname === "/__smoke-404__" || url.pathname === "/_astro/__smoke-404__.js")
				return new Response("missing", { status: 404, headers });
			if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/_astro/")) {
				const available = state.newAssets || !url.pathname.includes("lazy");
				if (!available) return new Response("missing", { status: 404, headers });
				headers.set("content-type", url.pathname.endsWith(".wasm") ? "application/wasm" : "text/javascript");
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
			if (["/", "/blog/rind"].includes(url.pathname)) {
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
		},
	});
	servers.push(server);
	return `http://127.0.0.1:${server.port}`;
}

function options(base: string, directory: string, extra: Partial<SmokeOptions> = {}): SmokeOptions {
	return { base: new URL(base), mode: "live" as Mode, dist: directory, timeoutMs: 1000, pollMs: 10, ...extra };
}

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
