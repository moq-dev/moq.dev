// Run the shipped code and Cloudflare's own asset router, including _headers and run_worker_first.
// Run with Node (Wrangler's runtime) after just install-worker and `just build live`.
import assert from "node:assert/strict";
import {
	existsSync,
	globSync,
	linkSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Key } from "@moq/auth";
import { unstable_dev } from "wrangler";
import { headersFor } from "../src/lib/robots.ts";

const REQUEST_CONCURRENCY = Math.max(4, Math.min(availableParallelism(), 8));

// Every distinct page route shape: root, top-level page, directory index, and nested blog post.
// scripts/check-pages.ts verifies every .html/.md pair on disk, and astro.config.ts + worker/index.test.ts
// prove run_worker_first statically.
const SAMPLED_PAGES = [
	{ path: "/", file: "index.html", md: "/index.md", checkNoSlash: false },
	{ path: "/huh/", file: "huh/index.html", md: "/huh.md", checkNoSlash: true },
	{ path: "/blog/", file: "blog/index.html", md: "/blog.md", checkNoSlash: false },
	{ path: "/blog/rind/", file: "blog/rind/index.html", md: "/blog/rind.md", checkNoSlash: true },
];

// Build an isolated staging asset tree under .tmp/ (same filesystem as dist/ so linkSync avoids EXDEV).
// Every file except `_headers` is hardlinked; `_headers` is written as a fresh inode so dist/_headers is never mutated.
function createStagingOverlay(srcDir) {
	mkdirSync(".tmp", { recursive: true });
	const destDir = mkdtempSync(join(".tmp", "dist-staging-"));
	const copyTree = (src, dest, isRoot) => {
		for (const entry of readdirSync(src, { withFileTypes: true })) {
			if (isRoot && entry.name === "_headers") continue;
			const srcPath = join(src, entry.name);
			const destPath = join(dest, entry.name);
			if (entry.isDirectory()) {
				mkdirSync(destPath);
				copyTree(srcPath, destPath, false);
			} else if (entry.isFile()) {
				linkSync(srcPath, destPath);
			} else {
				throw new Error(`unexpected non-file entry in ${srcDir}: ${srcPath}`);
			}
		}
	};
	try {
		copyTree(srcDir, destDir, true);
		const liveHeadersPath = join(srcDir, "_headers");
		const stagingHeadersPath = join(destDir, "_headers");
		const liveHeaders = existsSync(liveHeadersPath) ? readFileSync(liveHeadersPath, "utf8") : "";
		writeFileSync(stagingHeadersPath, headersFor("staging", liveHeaders), "utf8");
		if (existsSync(liveHeadersPath)) {
			assert.notEqual(
				statSync(liveHeadersPath).ino,
				statSync(stagingHeadersPath).ino,
				"staging _headers must never share an inode with dist/_headers",
			);
		}
		return destDir;
	} catch (error) {
		rmSync(destDir, { recursive: true, force: true });
		throw error;
	}
}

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

		for (const { path, file, md, checkNoSlash } of SAMPLED_PAGES) {
			assert(pages.includes(file), `${dir} is missing sampled page ${file}`);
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

			if (checkNoSlash) {
				const noSlash = path.slice(0, -1);
				tasks.push(async () => {
					const label = `${env} ${noSlash} text/html`;
					const res = await request(noSlash, 307, { headers: { Accept: "text/html" } });
					assert.equal(res.headers.get("Location"), path, label);
					assert.match(res.headers.get("Vary") ?? "", /(?:^|,)\s*Accept\s*(?:,|$)/i, label);
					assert.equal(res.headers.get("Link"), null, label);
					await res.body?.cancel();
				});
				tasks.push(async () => {
					const label = `${env} ${noSlash} text/markdown`;
					const [res, expectedBody] = await Promise.all([
						request(noSlash, 200, { headers: { Accept: "text/markdown" } }),
						read(md),
					]);
					assert.equal(res.headers.get("Content-Type")?.split(";")[0], "text/markdown", label);
					assert.match(res.headers.get("Vary") ?? "", /(?:^|,)\s*Accept\s*(?:,|$)/i, label);
					assert.equal(res.headers.get("Link"), null, label);
					assert.equal(await res.text(), expectedBody, label);
				});
			}
		}

		// Verify static JSON assets skip the Worker and keep their MIME and _headers rules.
		tasks.push(async () => {
			const res = await request("/blog.json", 200);
			assert.equal(res.headers.get("Content-Type")?.split(";", 1)[0], "application/json", `${env} /blog.json MIME`);
			assert.equal(res.headers.get("Vary"), null, `${env} /blog.json Vary`);
			await res.body?.cancel();
		});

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
		console.log(`${env} Worker OK across ${SAMPLED_PAGES.length} sampled route shapes (${pages.length} built pages).`);
	} finally {
		await server.stop();
	}
}

const stagingDir = createStagingOverlay("dist");
const cleanupStaging = () => rmSync(stagingDir, { recursive: true, force: true });
const onSignal = (signal) => {
	cleanupStaging();
	process.kill(process.pid, signal);
};
process.once("SIGINT", onSignal);
process.once("SIGTERM", onSignal);
try {
	await Promise.all([check("live", "dist"), check("staging", stagingDir)]);
} finally {
	process.off("SIGINT", onSignal);
	process.off("SIGTERM", onSignal);
	cleanupStaging();
}
