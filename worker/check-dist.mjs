// Run the shipped code and Cloudflare's own asset router, including _headers and run_worker_first.
// Run with Node (Wrangler's runtime) after just install-worker and both site builds.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Key } from "@moq/auth";
import { unstable_dev } from "wrangler";

const REQUEST_CONCURRENCY = Math.max(4, Math.min(availableParallelism(), 8));

// Parse public/_redirects once as an independent source of truth for both environments.
const redirectRules = readFileSync("public/_redirects", "utf8")
	.split(/\r?\n/)
	.map((line) => line.trim())
	.filter((line) => line && !line.startsWith("#"))
	.map((rule) => {
		const [rawSource, rawTarget, rawStatus, ...extra] = rule.split(/\s+/);
		assert(rawSource && rawTarget && rawStatus && extra.length === 0, `invalid redirect rule: ${rule}`);
		const status = Number(rawStatus);
		assert(Number.isInteger(status), `invalid redirect status: ${rule}`);
		const wildcard = rawSource.endsWith("/*");
		return {
			source: wildcard ? `${rawSource.slice(0, -1)}index.json` : rawSource,
			target: wildcard ? rawTarget.replaceAll(":splat", "index.json") : rawTarget,
			status,
		};
	});
assert(redirectRules.length > 0, "public/_redirects has no redirect rules");

async function runPool(tasks, limit) {
	let next = 0;
	const errors = [];
	const worker = async () => {
		while (errors.length === 0) {
			const task = tasks[next++];
			if (!task) return;
			try {
				await task();
			} catch (error) {
				errors.push(error instanceof Error ? error : new Error(String(error)));
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
	if (errors.length) {
		throw errors.length === 1 ? errors[0] : new Error(errors.map((error) => error.message).join("\n"));
	}
}

async function check(env, dir) {
	const server = await unstable_dev("worker/index.ts", {
		config: "wrangler.jsonc",
		env,
		assets: dir,
		// An explicit env file keeps local .dev.vars (including real secrets) out of the test.
		envFiles: ["worker/ci.env"],
		vars: { VOICE_KEY: JSON.stringify(await Key.generate("ES256")) },
		local: true,
		persist: false,
		logLevel: "error",
		experimental: { disableDevRegistry: true, watch: false, disableExperimentalWarning: true },
	});
	const read = (path) => readFile(join(dir, path), "utf8");
	const glob = (pattern) =>
		globSync(pattern, { cwd: dir })
			.map((file) => file.replaceAll("\\", "/"))
			.sort();
	async function request(path, status, init) {
		const res = await server.fetch(path, { redirect: "manual", ...init });
		const label = `${env} ${init?.method ?? "GET"} ${path} ${init?.headers?.Accept ?? ""}`;
		assert.equal(res.status, status, label);
		assert.equal(res.headers.get("X-Robots-Tag"), env === "staging" ? "noindex" : null, `${label} robots`);
		return res;
	}
	try {
		const pages = glob("**/*.html").filter((file) => file !== "404.html");
		assert(pages.includes("index.html"), `${dir} has no landing page`);

		const assets = glob("assets/*.{js,mjs,wasm}");
		assert(
			assets.some((file) => file.endsWith(".js")),
			`${dir} has no JavaScript asset`,
		);
		assert(
			assets.some((file) => file.endsWith(".wasm")),
			`${dir} has no WebAssembly asset`,
		);

		const astroAsset = glob("_astro/*.js")[0];
		assert(astroAsset, `${dir} has no _astro JavaScript asset`);

		const tasks = [];

		for (const file of pages) {
			const path = `/${file}`.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
			const md = `${path.replace(/\/$/, "") || "/index"}.md`;
			for (const Accept of ["text/html", "text/markdown"]) {
				tasks.push(async () => {
					const label = `${env} ${path} ${Accept}`;
					const [res, expectedBody] = await Promise.all([
						request(path, 200, { headers: { Accept } }),
						read(Accept === "text/html" ? file : md),
					]);
					assert.equal(res.headers.get("Content-Type")?.split(";")[0], Accept, label);
					assert.match(res.headers.get("Vary") ?? "", /(?:^|,)\s*Accept\s*(?:,|$)/i, label);
					if (Accept === "text/html") {
						assert.deepEqual(
							res.headers.get("Link")?.split(", "),
							[
								`<${md}>; rel="alternate"; type="text/markdown"`,
								'</llms.txt>; rel="index"; type="text/plain"',
								'<https://doc.moq.dev/.well-known/agent-skills/index.json>; rel="related"; type="application/json"',
							],
							label,
						);
					} else assert.equal(res.headers.get("Link"), null, label);
					assert.equal(await res.text(), expectedBody, label);
				});
			}
		}

		// Exercise a direct asset too. Its headers come only from the built _headers.
		tasks.push(async () => {
			const asset = await request(`/${astroAsset}`, 200);
			assert.match(asset.headers.get("Cache-Control") ?? "", /\bimmutable\b/);
			assert.equal(asset.headers.get("Vary"), null);
			await asset.body?.cancel();
		});

		for (const file of assets) {
			tasks.push(async () => {
				const response = await request(`/${file}`, 200);
				const expected = file.endsWith(".wasm") ? "application/wasm" : "text/javascript";
				assert.equal(response.headers.get("Content-Type")?.split(";", 1)[0], expected, `${env} ${file} MIME`);
				await response.body?.cancel();
			});
		}

		tasks.push(async () => {
			const [missing, notFoundBody] = await Promise.all([request("/_astro/missing.js", 404), read("404.html")]);
			assert.match(missing.headers.get("Content-Type") ?? "", /^text\/html\b/);
			assert.doesNotMatch(missing.headers.get("Cache-Control") ?? "", /\bimmutable\b/i);
			assert.equal(missing.headers.get("Link"), null);
			assert.equal(await missing.text(), notFoundBody);
		});

		tasks.push(async () => {
			const head = await request("/missing", 404, { method: "HEAD" });
			assert.match(head.headers.get("Content-Type") ?? "", /^text\/html\b/);
			assert.equal(await head.text(), "");
		});

		// Exercise every redirect rule through Wrangler's asset router and Worker.
		for (const { source, target, status } of redirectRules) {
			tasks.push(async () => {
				const res = await request(source, status);
				assert.equal(res.headers.get("Location"), target, `${env} redirect ${source}`);
				await res.body?.cancel();
			});
		}

		// Prove Worker Markdown negotiation cooperates with _redirects.
		tasks.push(async () => {
			const markdownRedirect = await request("/carla", 301, { headers: { Accept: "text/markdown" } });
			assert.equal(markdownRedirect.headers.get("Location"), "/fleet.md", `${env} redirect /carla text/markdown`);
			await markdownRedirect.body?.cancel();
		});

		for (const [path, repo] of [
			["moq", "git https://github.com/moq-dev/moq-go"],
			["moq-ffi", "mod https://go.moq.dev"],
		]) {
			tasks.push(async () => {
				const res = await request(`/${path}?go-get=1`, 200);
				assert((await res.text()).includes(`<meta name="go-import" content="moq.dev/${path} ${repo}">`), path);
			});
		}

		const token = "/voice/token";
		tasks.push(async () => {
			const res = await request(token, 405);
			assert.equal(res.headers.get("Allow"), "POST");
			await res.body?.cancel();
		});
		tasks.push(async () => {
			const plain = await request(token, 415, { method: "POST", body: "not JSON" });
			assert.equal(await plain.text(), "");
		});
		const headers = { "Content-Type": "application/json" };
		if (env === "staging") {
			tasks.push(async () => {
				const res = await request(token, 503, { method: "POST", headers, body: "{}" });
				assert.deepEqual(await res.json(), { error: "unconfigured" });
			});
		} else {
			// Each address has its own rate limit. All cases fail before contacting Turnstile.
			for (const [i, body] of ["{", "{}", '{"challenge":7}'].entries()) {
				tasks.push(async () => {
					const res = await request(token, 403, {
						method: "POST",
						headers: { ...headers, "CF-Connecting-IP": `192.0.2.${i + 1}` },
						body,
					});
					assert.deepEqual(await res.json(), { error: "challenge" });
				});
			}
		}

		await runPool(tasks, REQUEST_CONCURRENCY);
		console.log(`${env} Worker OK across ${pages.length} pages.`);
		return pages;
	} finally {
		await server.stop();
	}
}

const [live, staging] = await Promise.all([check("live", "dist"), check("staging", ".tmp/dist-staging")]);
assert.deepEqual(staging, live, "staging must serve the same pages as live");
