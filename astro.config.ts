import { readFile, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import mdx from "@astrojs/mdx";
import solidJs from "@astrojs/solid-js";
import { media } from "@moq/demo-ui/vite-plugin-moq-assets";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, passthroughImageService } from "astro/config";
import { createCssVariablesTheme } from "shiki";
import { markdown } from "./src/lib/markdown.ts";
import { markdownPath, SITE, workerFirst } from "./src/lib/site.ts";

// Colors come from the --astro-code-* variables in global.css.
const codeTheme = createCssVariablesTheme({ variablePrefix: "--astro-code-" });
// The stock theme paints HTML tag names like quoted strings, so `<script type="module">` reads as one color.
codeTheme.tokenColors?.push({ scope: "entity.name.tag", settings: { foreground: "var(--astro-code-token-keyword)" } });

// https://astro.build/config
export default defineConfig({
	site: SITE,
	output: "static",
	// The site has no Astro image pipeline. Keep future images as-is instead of enabling an optimizer.
	image: { service: passthroughImageService() },
	// Takumi renders the OG endpoints on libuv's worker pool (four threads by default).
	build: { concurrency: Math.min(availableParallelism(), 4) },
	markdown: {
		shikiConfig: { theme: codeTheme },
	},
	integrations: [
		mdx(),
		solidJs(),
		{
			// Every page's Markdown version beside it, such as dist/blog/rind.md for /blog/rind/, which
			// worker/index.ts serves to agents asking for text/markdown.
			name: "markdown",
			hooks: {
				"astro:build:done": async ({ dir, pages }) => {
					const written = new Set<string>();
					const full: string[] = [];
					for (const { pathname } of pages) {
						const path = `/${pathname}`;
						if (path === "/404/") continue;
						// Any other page would never negotiate.
						if (!workerFirst(path)) {
							throw new Error(`markdown: ${path} skips the Worker (wrangler.jsonc run_worker_first)`);
						}
						const html = await readFile(new URL(`.${path}index.html`, dir), "utf8");
						const md = markdownPath(path);
						if (!html.includes(`<link rel="alternate" type="text/markdown" href="${md}">`)) {
							throw new Error(`markdown: ${path} does not link ${md} from its head`);
						}
						const text = markdown(html, new URL(path, SITE));
						await writeFile(new URL(`.${md}`, dir), text);
						written.add(`${SITE}${md}`);
						if (path === "/") full.unshift(text);
						else if (!path.startsWith("/blog/")) full.push(text);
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
