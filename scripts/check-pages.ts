#!/usr/bin/env bun
// Crawl the files shipped to Cloudflare. Collect IDs before checking links, including links between pages.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { decodeHTML, decodeHTMLAttribute } from "entities";
import { markdown } from "../src/lib/markdown";
import type { Mode } from "../src/lib/robots";
import { markdownPath, SITE } from "../src/lib/site";
import { demoCards } from "./check-external-links";
import { checkLinks, type Reference, route } from "./check-links";

function inspect(html: string, from: string, refs: Reference[]) {
	const ids = new Set<string>();
	const canonicals: string[] = [];
	const paragraphs: string[] = [];
	const code: string[] = [];
	const tables: number[] = [];
	const frames: string[] = [];
	// Astro repeats client-only fallback content in a template for hydration.
	let template = 0;
	let controls = false;
	const stripped = new HTMLRewriter()
		.on("main button, main fieldset, main input, main select, main textarea", {
			element(el) {
				controls = true;
				el.replace(" ");
			},
		})
		.on("[id]", {
			element(el) {
				if (!template) ids.add(decodeHTMLAttribute(el.getAttribute("id") ?? ""));
			},
		})
		.on("a[href], link, img[src], image[href], video[src], video[poster], source[src], script[src], iframe[src]", {
			element(el) {
				const rel = el.getAttribute("rel")?.toLowerCase().split(/\s+/) ?? [];
				if (el.tagName === "link" && rel.includes("canonical")) canonicals.push(el.getAttribute("href") ?? "");
				for (const attr of ["href", "src", "poster"]) {
					const raw = el.getAttribute(attr);
					if (raw === null) continue;
					const value = decodeHTMLAttribute(raw);
					if (el.tagName === "iframe") frames.push(value);
					const asset =
						el.tagName === "link"
							? !rel.some((r) => r === "canonical" || r === "alternate")
							: el.tagName !== "a" && el.tagName !== "iframe";
					refs.push({ from, value, asset });
				}
			},
		})
		.on("main p", {
			element() {
				paragraphs.push("");
			},
			text({ text }) {
				paragraphs[paragraphs.length - 1] += text;
			},
		})
		.on("template", {
			element(el) {
				template++;
				el.onEndTag(() => {
					template--;
				});
			},
		})
		.on("main pre", {
			element() {
				if (!template) code.push("");
			},
			text({ text }) {
				if (!template) code[code.length - 1] += text;
			},
		})
		.on("main table", {
			element() {
				if (!template) tables.push(0);
			},
		})
		.on("main tr", {
			element() {
				if (!template) tables[tables.length - 1]++;
			},
		})
		.transform(html);
	return {
		ids,
		canonicals,
		paragraphs,
		frames,
		// Button labels can leak as plain text. Removing the controls before conversion must change nothing.
		withoutControls: controls ? markdown(stripped, new URL(from, SITE)) : undefined,
		tables,
		code: code.map((s) => decodeHTML(s).trim().replaceAll("\t", "    ")),
	};
}

// Parse GFM independently of the site's hast-to-mdast converter. Examples containing HTML or links are inert.
export function checkMarkdown(
	file: string,
	text: string,
	refs: Reference[],
	expected?: { code: string[]; tables: number[]; withoutControls?: string },
) {
	const errors: string[] = [];
	const code: string[] = [];
	const tables: number[] = [];
	let rows = 0;
	let titled = false;
	const prose = Bun.markdown.render(
		text,
		{
			heading(label, { level }) {
				if (level === 1 && label.trim()) titled = true;
				return label;
			},
			link(label, { href }) {
				if (!label.trim()) errors.push(`${file}: empty link to ${href}`);
				refs.push({ from: file, value: href });
				return label;
			},
			image(label, { src }) {
				refs.push({ from: file, value: src, asset: true });
				return label || "image";
			},
			code(body) {
				code.push(body.trim());
			},
			codespan() {
				return "code";
			},
			tr(content) {
				rows++;
				return content;
			},
			table(content) {
				tables.push(rows);
				rows = 0;
				return content;
			},
		},
		{ noIndentedCodeBlocks: true },
	);
	if (!titled) errors.push(`${file}: missing nonempty top-level heading`);
	if (/<(?:button|input|select|textarea|fieldset|template)\b/i.test(prose)) errors.push(`${file}: leaked UI control`);
	if (expected?.withoutControls !== undefined && text !== expected.withoutControls)
		errors.push(`${file}: Markdown differs with interactive controls removed`);
	if (expected && !Bun.deepEquals(code, expected.code)) errors.push(`${file}: fenced code differs from rendered page`);
	if (expected && !Bun.deepEquals(tables, expected.tables))
		errors.push(`${file}: GFM tables differ from rendered page`);
	return errors;
}

function checkMedia(files: Set<string>, errors: string[]) {
	// Worklet and libav URLs are constructed by the libraries, absent from the rendered HTML.
	for (const pkg of ["@moq/watch", "@moq/publish"]) {
		const assets = readdirSync(new URL("./assets/", import.meta.resolve(pkg)));
		for (const ext of [".js", ".wasm"]) {
			if (!assets.some((name) => name.endsWith(ext))) errors.push(`${pkg} ships no ${ext} assets`);
		}
		for (const name of assets) if (!files.has(`/assets/${name}`)) errors.push(`missing /assets/${name} from ${pkg}`);
	}
}

export function siteFiles(entries: Iterable<string>): Set<string> {
	return new Set(Array.from(entries, (p) => `/${p.replaceAll("\\", "/")}`));
}

const DOC_LLMS_PATHS = [
	"llms-full.txt",
	"setup/agent.md",
	"lib/js.md",
	"concept/transport.md",
	"concept/standard.md",
	"concept/use-case/compare.md",
	"lib.md",
	"bin/cli.md",
] as const;

export function expectedPages(pagesRoot: string): string[] {
	return [...new Bun.Glob("**/*.{astro,mdx}").scanSync(pagesRoot)]
		.map((file) =>
			file
				.replaceAll("\\", "/")
				.replace(/\.(astro|mdx)$/, "")
				.replace(/(^|\/)index$/, "")
				.replace(/\/$/, ""),
		)
		.filter((path) => path !== "404")
		.map((path) => (path ? `${SITE}/${path}/` : `${SITE}/`))
		.sort();
}

export function checkSitemap(sitemap: string, expected: string[]): string[] {
	const errors: string[] = [];
	const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort();
	if (!Bun.deepEquals(locs, expected)) {
		const expectedSet = new Set(expected);
		const actualSet = new Set(locs);
		const missing = expected.filter((url) => !actualSet.has(url));
		const extra = locs.filter((url) => !expectedSet.has(url));
		errors.push(`/sitemap.xml: loc mismatch (missing=${JSON.stringify(missing)}, extra=${JSON.stringify(extra)})`);
	}

	// Blog posts, and only blog posts, carry a lastmod.
	const entries = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)];
	if (entries.length !== expected.length) {
		errors.push(`/sitemap.xml: expected ${expected.length} <url> entries, found ${entries.length}`);
	}
	for (const [, loc, lastmod] of entries) {
		if (/^https:\/\/moq\.dev\/blog\/[^/]+\/$/.test(loc)) {
			if (!lastmod || !/^\d{4}-\d{2}-\d{2}$/.test(lastmod)) {
				errors.push(`/sitemap.xml: blog post ${loc} missing YYYY-MM-DD lastmod (got ${JSON.stringify(lastmod)})`);
			}
		} else if (lastmod !== undefined) {
			errors.push(`/sitemap.xml: non-blog page ${loc} must not carry lastmod (${lastmod})`);
		}
	}
	return errors;
}

export function checkLlms(llms: string, expected: string[]): string[] {
	const errors: string[] = [];
	const links = [...llms.matchAll(/^- \[.+?\]\((https:\/\/moq\.dev\/[^)]+)\)/gm)].map((match) => match[1]).sort();
	const markdown = expected.map((url) => (url === `${SITE}/` ? `${SITE}/index.md` : url.replace(/\/$/, ".md")));
	const expectedLinks = [...markdown, `${SITE}/llms-full.txt`].sort();
	if (!Bun.deepEquals(links, expectedLinks)) {
		const expectedSet = new Set(expectedLinks);
		const actualSet = new Set(links);
		const missing = expectedLinks.filter((url) => !actualSet.has(url));
		const extra = links.filter((url) => !expectedSet.has(url));
		errors.push(`/llms.txt: link mismatch (missing=${JSON.stringify(missing)}, extra=${JSON.stringify(extra)})`);
	}

	const sections = llms.split(/^## /m);
	const [, docs, overview, cases, demos, optional] = sections;
	if (sections.length !== 6) {
		errors.push(`/llms.txt: expected 5 sections, found ${sections.length - 1}`);
	}
	if (!docs?.startsWith("Docs\n")) errors.push("/llms.txt: missing Docs section");
	else {
		if (!docs.includes("- [doc.moq.dev](https://doc.moq.dev/llms.txt)"))
			errors.push("/llms.txt: Docs section missing doc.moq.dev/llms.txt");
		if (!docs.includes("](https://moq.dev/llms-full.txt)"))
			errors.push("/llms.txt: Docs section missing moq.dev/llms-full.txt");
		for (const path of DOC_LLMS_PATHS) {
			if (!docs.includes(`](https://doc.moq.dev/${path}): `))
				errors.push(`/llms.txt: Docs section missing doc.moq.dev/${path}`);
		}
	}
	if (!overview?.startsWith("Overview & Explainer\n")) errors.push("/llms.txt: missing Overview & Explainer section");
	else {
		if (!overview.includes("](https://moq.dev/index.md)")) errors.push("/llms.txt: Overview missing /index.md");
		if (!overview.includes("](https://moq.dev/huh.md)")) errors.push("/llms.txt: Overview missing /huh.md");
	}
	if (!cases?.startsWith("Use Cases\n")) errors.push("/llms.txt: missing Use Cases section");
	else if (!cases.includes("](https://moq.dev/robotics.md)")) errors.push("/llms.txt: Use Cases missing /robotics.md");
	if (!demos?.startsWith("Live Demos\n")) errors.push("/llms.txt: missing Live Demos section");
	else if (!demos.includes("](https://moq.dev/demo.md)")) errors.push("/llms.txt: Live Demos missing /demo.md");
	if (!optional || !/^Optional\n\n.*current APIs.*https:\/\/doc\.moq\.dev/.test(optional)) {
		errors.push("/llms.txt: missing Optional section with doc.moq.dev current APIs note");
	} else {
		const dated = [...optional.matchAll(/\]\((https:\/\/moq\.dev\/blog\/[^)]+)\) \(\d{4}-\d{2}-\d{2}\)/g)]
			.map((m) => m[1])
			.sort();
		const expectedBlog = markdown.filter((link) => link.includes("/blog/")).sort();
		if (!Bun.deepEquals(dated, expectedBlog)) {
			errors.push("/llms.txt: Optional section blog links do not match dated blog Markdown list");
		}
	}
	return errors;
}

export function checkBlogArchive(rawJson: string, blogDir: string): string[] {
	const errors: string[] = [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawJson);
	} catch (error) {
		return [`/blog.json: invalid JSON (${error instanceof Error ? error.message : String(error)})`];
	}
	const blogFiles = readdirSync(blogDir)
		.filter((file) => file.endsWith(".mdx"))
		.sort();
	if (blogFiles.length === 0) return ["/blog.json: no .mdx blog sources found"];
	const expected = {
		posts: blogFiles.map((file) => ({
			url: `${SITE}/blog/${file.slice(0, -4)}`,
			content: readFileSync(join(blogDir, file), "utf8"),
		})),
	};
	if (!Bun.deepEquals(parsed, expected)) {
		errors.push("/blog.json: built archive does not match src/pages/blog/*.mdx URLs and source contents");
	}
	return errors;
}

function verify(mode: Mode, dir: string) {
	const errors: string[] = [];
	const read = (file: string) => readFileSync(join(dir, file), "utf8");
	const files = siteFiles(new Bun.Glob("**/*").scanSync({ cwd: dir, dot: true }));
	const ids = new Map<string, Set<string>>();
	const refs: Reference[] = [];
	const pages = new Map<string, ReturnType<typeof inspect>>();
	const staging = mode === "staging";
	for (const file of files) {
		if (!file.endsWith(".html")) continue;
		const path = route(file);
		const page = inspect(read(file), path, refs);
		ids.set(file, page.ids);
		const missing = file === "/404.html";
		const want = staging || missing ? [] : [SITE + path];
		if (!Bun.deepEquals(page.canonicals, want))
			errors.push(`${path}: canonical ${JSON.stringify(page.canonicals)}, want ${JSON.stringify(want)}`);
		if (missing) continue;
		const md = markdownPath(path);
		if (!files.has(md)) errors.push(`${path}: missing ${md}`);
		pages.set(md, page);
	}
	if (!files.has("/404.html")) errors.push("missing /404.html");

	const full = read("/llms-full.txt");
	for (const file of files) {
		if (!file.endsWith(".md")) continue;
		const text = read(file);
		errors.push(...checkMarkdown(file, text, refs, pages.get(file)));
		if (pages.has(file) && !file.startsWith("/blog/") && file !== "/blog.md" && !full.includes(text))
			errors.push(`/llms-full.txt: missing content of ${file}`);
	}
	errors.push(...checkMarkdown("/llms-full.txt", full, refs));
	const redirects = readFileSync("public/_redirects", "utf8");
	if (read("/_redirects") !== redirects) errors.push("built _redirects differs from public/_redirects");
	errors.push(...checkLinks(files, ids, refs, redirects));
	checkMedia(files, errors);

	const pagesRoot = resolve(import.meta.dir, "../src/pages");
	const expected = expectedPages(pagesRoot);
	if (!files.has("/sitemap.xml")) errors.push("missing /sitemap.xml");
	else errors.push(...checkSitemap(read("/sitemap.xml"), expected));
	if (!files.has("/llms.txt")) errors.push("missing /llms.txt");
	else errors.push(...checkLlms(read("/llms.txt"), expected));
	if (!files.has("/blog.json")) errors.push("missing /blog.json");
	else errors.push(...checkBlogArchive(read("/blog.json"), join(pagesRoot, "blog")));

	const standards =
		"Build first, argue later. MoQ is being standardized by the IETF as a new RFC. We ship moq-lite today: a forwards-compatible subset of moq-transport that works with any MoQ CDN.";
	if (!pages.get("/index.md")?.paragraphs.some((p) => p.replace(/\s+/g, " ").trim() === standards))
		errors.push(`/: no paragraph reads "${standards}"`);

	// The post-deploy probe compares these with demo.moq.dev.
	if (!demoCards(read("/demo/index.html")).length) errors.push("/demo: no links in a data-demo-list");

	// Each diagram renders on the server, pre-seeded, so a crash in one shows up here rather than as a blank card.
	const huh = read("/huh/index.html");
	for (const id of ["quic", "congestion", "groups", "tracks", "discovery", "routing", "timestamps", "max-age", "why"]) {
		if (!pages.get("/huh.md")?.ids.has(id)) errors.push(`/huh: missing section id="${id}"`);
	}
	for (const drawn of [
		"one ordered byte stream",
		"Arrows change the priority",
		"oldest frame first",
		"Unsubscribe everyone",
		"take it online or offline",
		"long-haul links",
		"start = ",
		"the widest budget",
	]) {
		if (!huh.includes(drawn)) errors.push(`/huh: missing diagram text "${drawn}"`);
	}

	const noindex = /^\/\*\r?\n[ \t]+X-Robots-Tag:[ \t]+noindex[ \t]*$/im.test(read("/_headers"));
	if (noindex !== staging) errors.push(`/_headers: expected /* noindex = ${staging}`);
	const pro = staging ? "https://kixel.wtf" : "https://kixel.ai";
	const publisher = staging ? "https://new.moq.pub" : "https://moq.pub";
	const watch = staging ? "https://new.moq.watch" : "https://moq.watch";
	const proLinks = refs.filter(
		({ from, value }) => from === "/" && (value === "https://kixel.wtf" || value === "https://kixel.ai"),
	);
	if (!proLinks.length || proLinks.some(({ value }) => value !== pro)) errors.push(`/: expected links to ${pro}`);
	if (!pages.get("/publish.md")?.frames.includes(publisher)) errors.push(`/publish: missing ${publisher} iframe`);
	// /watch is client-only. Its server-rendered iframe example uses the same watchUrl as the player.
	if (!pages.get("/watch.md")?.code.some((s) => s.startsWith(`<iframe src="${watch}/`)))
		errors.push(`/watch: missing ${watch} embed`);

	if (errors.length) throw new Error(`${dir} (${mode}) is broken:\n  ${errors.join("\n  ")}`);
	console.log(`${mode} pages, Markdown, redirects and assets OK across ${ids.size} HTML files.`);
}

if (import.meta.main) {
	const [mode = "live", dir = "dist"] = process.argv.slice(2);
	if (mode !== "live" && mode !== "staging") throw new Error(`unknown mode ${mode}`);
	verify(mode, dir);
}
