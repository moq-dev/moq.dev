import { readFile, writeFile } from "node:fs/promises";
import mdx from "@astrojs/mdx";
import solidJs from "@astrojs/solid-js";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import { createCssVariablesTheme } from "shiki";
import { worklet } from "./moq/js/common/vite-plugin-worklet.ts";
import { markdown } from "./src/lib/markdown.ts";
import { markdownPath, SITE } from "./src/lib/site.ts";

// Colors come from the --astro-code-* variables in global.css, shared with highlight.js.
const codeTheme = createCssVariablesTheme({ variablePrefix: "--astro-code-" });
// The stock theme paints HTML tag names like quoted strings, so `<script type="module">` reads as one color.
codeTheme.tokenColors?.push({ scope: "entity.name.tag", settings: { foreground: "var(--astro-code-token-keyword)" } });

// Pages still being built, by route. Only `astro dev` and a `--mode staging` build serve them; every other build
// (live, or no mode at all) leaves them out, so production 404s them, and since they live outside src/pages, no
// sitemap.xml or llms.txt lists them. Launching one moves its file into src/pages and deletes its entry here.
const UNRELEASED: Record<string, string> = {
	"/huh": "./src/unreleased/huh.astro", // launched by /quest/m2/huh/routing-and-timestamps.md
};

// Astro hands its config no mode, so read the CLI's own `--mode` flag.
const flag = process.argv.indexOf("--mode");
const mode =
	flag >= 0 ? process.argv[flag + 1] : process.argv.find((arg) => arg.startsWith("--mode="))?.slice("--mode=".length);

// https://astro.build/config
export default defineConfig({
	site: SITE,
	output: "static",
	markdown: {
		shikiConfig: { theme: codeTheme },
	},
	integrations: [
		mdx(),
		solidJs(),
		{
			name: "unreleased",
			hooks: {
				"astro:config:setup": ({ command, injectRoute }) => {
					if (command !== "dev" && mode !== "staging") return;
					for (const [pattern, entrypoint] of Object.entries(UNRELEASED)) injectRoute({ pattern, entrypoint });
				},
			},
		},
		{
			// Every page's Markdown version beside it, such as dist/blog/rind.md for /blog/rind/, which
			// worker/index.ts serves to agents asking for text/markdown.
			name: "markdown",
			hooks: {
				"astro:build:done": async ({ dir, pages }) => {
					const written = new Set<string>();
					for (const { pathname } of pages) {
						const path = `/${pathname}`;
						if (path === "/404/") continue;
						// wrangler.jsonc runs the Worker only for `/` and dotless paths starting with a letter, so
						// any other page would never negotiate.
						if (path !== "/" && !/^\/[a-z][^.]*$/.test(path)) {
							throw new Error(`markdown: ${path} skips the Worker (wrangler.jsonc run_worker_first)`);
						}
						const html = await readFile(new URL(`.${path}index.html`, dir), "utf8");
						const md = markdownPath(path);
						if (!html.includes(`<link rel="alternate" type="text/markdown" href="${md}">`)) {
							throw new Error(`markdown: ${path} does not link ${md} from its head`);
						}
						await writeFile(new URL(`.${md}`, dir), markdown(html, new URL(path, SITE)));
						written.add(`${SITE}${md}`);
					}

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
		plugins: [tailwindcss(), worklet()],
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
