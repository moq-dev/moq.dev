// Run the shipped code and Cloudflare's own asset router, including _headers and run_worker_first.
// Run with Node (Wrangler's runtime) after just install-worker and both site builds.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Key } from "@moq/auth";
import { unstable_dev } from "wrangler";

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
	const read = (path) => readFileSync(join(dir, path), "utf8");
	async function request(path, status, init) {
		const res = await server.fetch(path, { redirect: "manual", ...init });
		const label = `${env} ${init?.method ?? "GET"} ${path} ${init?.headers?.Accept ?? ""}`;
		assert.equal(res.status, status, label);
		assert.equal(res.headers.get("X-Robots-Tag"), env === "staging" ? "noindex" : null, `${label} robots`);
		return res;
	}
	try {
		const pages = globSync("**/*.html", { cwd: dir })
			.filter((file) => file !== "404.html")
			.sort();
		assert(pages.includes("index.html"), `${dir} has no landing page`);
		for (const file of pages) {
			const path = `/${file}`.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
			const md = `${path.replace(/\/$/, "") || "/index"}.md`;
			for (const Accept of ["text/html", "text/markdown"]) {
				const label = `${env} ${path} ${Accept}`;
				const res = await request(path, 200, { headers: { Accept } });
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
				assert.equal(await res.text(), read(Accept === "text/html" ? file : md), label);
			}
		}

		// Exercise a direct asset too. Its headers come only from the built _headers.
		const asset = await request(`/${globSync("_astro/*.js", { cwd: dir })[0]}`, 200);
		assert.match(asset.headers.get("Cache-Control") ?? "", /\bimmutable\b/);
		assert.equal(asset.headers.get("Vary"), null);
		await asset.body.cancel();

		const assets = globSync("assets/*.{js,mjs,wasm}", { cwd: dir }).sort();
		assert(
			assets.some((file) => file.endsWith(".js")),
			`${dir} has no JavaScript asset`,
		);
		assert(
			assets.some((file) => file.endsWith(".wasm")),
			`${dir} has no WebAssembly asset`,
		);
		for (const file of assets) {
			const response = await request(`/${file}`, 200);
			const expected = file.endsWith(".wasm") ? "application/wasm" : "text/javascript";
			assert.equal(response.headers.get("Content-Type")?.split(";", 1)[0], expected, `${env} ${file} MIME`);
			await response.body.cancel();
		}

		const missing = await request("/_astro/missing.js", 404);
		assert.match(missing.headers.get("Content-Type") ?? "", /^text\/html\b/);
		assert.doesNotMatch(missing.headers.get("Cache-Control") ?? "", /\bimmutable\b/i);
		assert.equal(missing.headers.get("Link"), null);
		assert.equal(await missing.text(), read("404.html"));
		const head = await request("/missing", 404, { method: "HEAD" });
		assert.match(head.headers.get("Content-Type") ?? "", /^text\/html\b/);
		assert.equal(await head.text(), "");

		for (const [path, repo] of [
			["moq", "git https://github.com/moq-dev/moq-go"],
			["moq-ffi", "mod https://go.moq.dev"],
		]) {
			const res = await request(`/${path}?go-get=1`, 200);
			assert((await res.text()).includes(`<meta name="go-import" content="moq.dev/${path} ${repo}">`), path);
		}

		const token = "/voice/token";
		assert.equal((await request(token, 405)).headers.get("Allow"), "POST");
		const plain = await request(token, 415, { method: "POST", body: "not JSON" });
		assert.equal(await plain.text(), "");
		const headers = { "Content-Type": "application/json" };
		if (env === "staging") {
			const res = await request(token, 503, { method: "POST", headers, body: "{}" });
			assert.deepEqual(await res.json(), { error: "unconfigured" });
		} else {
			// Each address has its own rate limit. All cases fail before contacting Turnstile.
			for (const [i, body] of ["{", "{}", '{"challenge":7}'].entries()) {
				const res = await request(token, 403, {
					method: "POST",
					headers: { ...headers, "CF-Connecting-IP": `192.0.2.${i + 1}` },
					body,
				});
				assert.deepEqual(await res.json(), { error: "challenge" });
			}
		}
		console.log(`${env} Worker OK across ${pages.length} pages.`);
		return pages;
	} finally {
		await server.stop();
	}
}

const live = await check("live", "dist");
const staging = await check("staging", ".tmp/dist-staging");
assert.deepEqual(staging, live, "staging must serve the same pages as live");
