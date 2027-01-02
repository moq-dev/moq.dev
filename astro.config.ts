import { readFile, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import mdx from "@astrojs/mdx";
import solidJs from "@astrojs/solid-js";
import { media } from "@moq/demo-ui/vite-plugin-moq-assets";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, passthroughImageService } from "astro/config";
import { createCssVariablesTheme } from "shiki";
import type { MarkdownJob, MarkdownResult } from "./scripts/markdown-worker.ts";
import { markdown } from "./src/lib/markdown.ts";
import { markdownPath, SITE, workerFirst } from "./src/lib/site.ts";

// Colors come from the --astro-code-* variables in global.css.
const codeTheme = createCssVariablesTheme({ variablePrefix: "--astro-code-" });
// The stock theme paints HTML tag names like quoted strings, so `<script type="module">` reads as one color.
codeTheme.tokenColors?.push({ scope: "entity.name.tag", settings: { foreground: "var(--astro-code-token-keyword)" } });

// Bounded worker count: more than ~6 V8 isolates adds startup contention for ~45 pages without reducing the longest-page floor.
const MARKDOWN_WORKERS = Math.min(availableParallelism(), 6);

let projectRoot: URL | undefined;
let prewarmedWorkers: Worker[] | undefined;

function spawnMarkdownWorkers(count: number, root: URL): Worker[] {
	const workerUrl = new URL("./scripts/markdown-worker.ts", root);
	return Array.from({ length: count }, () => {
		const worker = new Worker(workerUrl);
		// Keep unref'd until astro:build:done so a build failure earlier in Vite exits cleanly.
		worker.unref();
		return worker;
	});
}

async function convertPages(jobs: MarkdownJob[], workers: Worker[]): Promise<string[]> {
	const texts = new Array<string>(jobs.length);
	if (jobs.length === 0) return texts;
	if (workers.length <= 1) {
		for (const job of jobs) {
			const text = markdown(job.html, new URL(job.path, SITE));
			await writeFile(job.mdPath, text);
			texts[job.id] = text;
		}
		return texts;
	}

	// Dispatch the largest HTML pages first so heavy posts never sit at the tail of the pool.
	const queue = [...jobs].sort((a, b) => b.html.length - a.html.length);
	let next = 0;
	let completed = 0;
	let settled = false;

	await new Promise<void>((resolve, reject) => {
		const fail = (error: unknown) => {
			if (settled) return;
			settled = true;
			reject(error instanceof Error ? error : new Error(String(error)));
		};
		const dispatch = (worker: Worker) => {
			if (settled || next >= queue.length) return;
			worker.postMessage(queue[next++]);
		};
		for (const worker of workers) {
			worker.ref();
			worker.on("message", (msg: MarkdownResult) => {
				if (settled) return;
				if ("error" in msg) {
					fail(new Error(msg.error));
					return;
				}
				texts[msg.id] = msg.text;
				if (++completed === queue.length) {
					settled = true;
					resolve();
					return;
				}
				dispatch(worker);
			});
			worker.on("error", fail);
			worker.on("exit", (code) => {
				if (!settled && code !== 0) fail(new Error(`markdown worker exited with code ${code}`));
			});
			dispatch(worker);
		}
	});
	return texts;
}

// https://astro.build/config
export default defineConfig({
	site: SITE,
	output: "static",
	// The site has no Astro image pipeline. Keep future images as-is instead of enabling an optimizer.
	image: { service: passthroughImageService() },
	build: { concurrency: availableParallelism() },
	markdown: {
		shikiConfig: { theme: codeTheme },
	},
	integrations: [
		mdx(),
		solidJs(),
		{
			// Concurrent Astro builds that share a cache race to replace its optimized dependencies, and the loser
			// fails with EEXIST (#529). Keep each output directory isolated so local live/staging builds don't collide.
			name: "cache-per-output",
			hooks: {
				"astro:config:setup": ({ command, config, updateConfig }) => {
					const out = relative(fileURLToPath(config.root), fileURLToPath(config.outDir));
					const key = `${command}-${out.replace(/[^\w.-]+/g, "_")}`;
					updateConfig({ cacheDir: new URL(`./${key}/`, config.cacheDir) });
				},
			},
		},
		{
			// Every page's Markdown version beside it, such as dist/blog/rind.md for /blog/rind/, which
			// worker/index.ts serves to agents asking for text/markdown.
			name: "markdown",
			hooks: {
				"astro:config:done": ({ config }) => {
					projectRoot = config.root;
				},
				"astro:build:start": () => {
					// Pre-warm V8 isolates during Vite bundling so astro:build:done starts immediately.
					if (MARKDOWN_WORKERS > 1 && projectRoot) {
						prewarmedWorkers = spawnMarkdownWorkers(MARKDOWN_WORKERS, projectRoot);
					}
				},
				"astro:build:done": async ({ dir, pages }) => {
					const workers = prewarmedWorkers ?? [];
					prewarmedWorkers = undefined;
					try {
						const written = new Set<string>();
						const targets = pages.map(({ pathname }) => `/${pathname}`).filter((path) => path !== "/404/");
						for (const path of targets) {
							// Any other page would never negotiate.
							if (!workerFirst(path)) {
								throw new Error(`markdown: ${path} skips the Worker (wrangler.jsonc run_worker_first)`);
							}
						}

						const jobs = await Promise.all(
							targets.map(async (path, id): Promise<MarkdownJob> => {
								const html = await readFile(new URL(`.${path}index.html`, dir), "utf8");
								const md = markdownPath(path);
								if (!html.includes(`<link rel="alternate" type="text/markdown" href="${md}">`)) {
									throw new Error(`markdown: ${path} does not link ${md} from its head`);
								}
								written.add(`${SITE}${md}`);
								return { id, path, html, mdPath: fileURLToPath(new URL(`.${md}`, dir)) };
							}),
						);

						if (workers.length === 0 && MARKDOWN_WORKERS > 1 && jobs.length > 1 && projectRoot) {
							workers.push(...spawnMarkdownWorkers(Math.min(MARKDOWN_WORKERS, jobs.length), projectRoot));
						}
						const texts = await convertPages(jobs, workers);

						// Assemble llms-full.txt in deterministic page order: `/` first, then non-blog pages.
						const full: string[] = [];
						for (let i = 0; i < targets.length; i++) {
							const path = targets[i];
							if (path === "/") full.unshift(texts[i]);
							else if (!path.startsWith("/blog/")) full.push(texts[i]);
						}

						const intro =
							"# moq.dev\n\n> For current APIs, see [the full documentation](https://doc.moq.dev/llms-full.txt).\n";
						await writeFile(new URL("./llms-full.txt", dir), [intro, ...full].join("\n"));
						written.add(`${SITE}/llms-full.txt`);

						// llms.txt links each page's Markdown, so a page it names without one is a broken link.
						const llms = await readFile(new URL("./llms.txt", dir), "utf8");
						for (const [, link] of llms.matchAll(/\]\((https:\/\/moq\.dev\/[^)]*)\)/g)) {
							if (!written.has(link)) throw new Error(`markdown: llms.txt links ${link}, which was not built`);
						}
					} finally {
						await Promise.all(workers.map((worker) => worker.terminate()));
					}
				},
			},
		},
	],
	vite: {
		plugins: [tailwindcss(), media("@moq/watch", "@moq/publish")],
		build: {
			target: "esnext",
		},
		resolve: {
			alias: {
				"@": "/src",
			},
		},
	},
});
