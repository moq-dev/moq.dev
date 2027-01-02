import { expect, test } from "bun:test";
import { checkLinks, type Reference, route } from "./check-links";
import { checkMarkdown, siteFiles } from "./check-pages";

const files = new Set(["/index.html", "/blog/post/index.html", "/blog/post.md", "/photo one.png", "/_headers"]);
const ids = new Map([["/blog/post/index.html", new Set(["a&b"])]]);
const check = (config: string, ...urls: string[]) =>
	checkLinks(
		files,
		ids,
		urls.map((value) => ({ from: "/blog/post/", value })),
		config,
	);

test("resolve relative, redirected, query and fragment URLs against the destination page", () => {
	const config = `/old /blog/post 301
/docs/* https://doc.moq.dev/:splat 302`;
	expect(
		check(config, "#a%26b", "?x=1#a&b", "/old#a&b", "../../photo%20one.png", "/docs/api", "/blog/post.md"),
	).toEqual([]);
	for (const bad of [
		"",
		"/old#missing",
		"#missing",
		"../typo",
		"/_headers",
		"https://moq.dev/lost",
		"//new.moq.dev/lost",
	])
		expect(check(config, bad)).toHaveLength(1);
	expect(checkLinks(files, ids, [{ from: "/", value: "/blog/post", asset: true }], "")).toHaveLength(1);
});

test("decode both sides of redirects and report every malformed URL with its source", () => {
	expect(check("/caf%C3%A9 /blog/post 301", "/café#a%26b", "/caf%C3%A9")).toEqual([]);
	expect(check("", "/bad%", "#%ff")).toEqual([
		'/blog/post/: "/bad%": invalid URL escape',
		'/blog/post/: "#%ff": invalid URL escape',
	]);
});

test("reject malformed redirects and collisions with built files and clean URLs", () => {
	for (const rule of [
		"old / 301",
		"/old",
		"/old bad 301",
		"/old //other 301",
		"/old / 404",
		"/old / 301 extra",
		"/old / 301\n/old / 301",
		"/blog/post / 302",
		"/blog/post/ / 302",
		"/blog/post.md / 302",
		"/photo%20one.png / 302",
		"/malformed% / 302",
		"/blog/* https://doc.moq.dev/:splat 301",
		"/a/* /b/:splat 301",
		"/a https://example.org/:splat 301",
	]) {
		expect(check(rule), rule).not.toEqual([]);
	}
});

test("every redirect path must terminate, even in a disconnected component", () => {
	const sources = ["/a", "/b", "/c"];
	const choices = [...sources, "/", "/missing"];
	// Independent oracle: grow the set of sources that can reach the only built target.
	for (const a of choices)
		for (const b of choices)
			for (const c of choices) {
				const targets = [a, b, c];
				const config = sources.map((source, i) => `${source} ${targets[i]} 301`).join("\n");
				const reachable = new Set(["/"]);
				for (const _ of sources) {
					for (const [i, target] of targets.entries()) if (reachable.has(target)) reachable.add(sources[i]);
				}
				expect(check(config).length === 0, config).toBe(sources.every((src) => reachable.has(src)));
			}
});

test("parse the document as GFM, ignoring apparent controls, headings and links inside examples", () => {
	const code = "# example\n<button>[x](/missing)</button>";
	const fence = ["```html", code, "```"].join("\n");
	const table = "| a |\n| - |\n| 1 |";
	const expected = { code: [code], tables: [2] };
	const doc = `# Title\n\n${fence}\n\n${table}`;
	const refs: Reference[] = [];
	expect(checkMarkdown("/test.md", doc, refs, expected)).toEqual([]);
	expect(refs).toEqual([]);
	for (const broken of [
		fence,
		doc.replace(table, "a 1"),
		doc.replace(fence, ""),
		`${doc}\n\n<button>Play</button>`,
		`${doc}\n\n[](/)`,
	]) {
		expect(checkMarkdown("/test.md", broken, [], expected)).not.toEqual([]);
	}
	for (const link of ["[x]()", "[x](https://moq.dev/missing)", "![x](/missing)", "[x](/blog/post#missing)"]) {
		const links: Reference[] = [];
		checkMarkdown("/llms-full.txt", `# Title\n\n${link}`, links);
		expect(checkLinks(files, ids, links, "")).toHaveLength(1);
	}
});

test("normalize Windows backslash glob paths into POSIX site inventory", () => {
	const winFiles = siteFiles(["index.html", "blog\\post\\index.html", "blog\\post.md", "assets\\worklet.js"]);
	expect(winFiles).toEqual(new Set(["/index.html", "/blog/post/index.html", "/blog/post.md", "/assets/worklet.js"]));
	expect(
		Array.from(winFiles)
			.filter((file) => file.endsWith(".html"))
			.map(route)
			.sort(),
	).toEqual(["/", "/blog/post/"]);
	expect(winFiles.has("/assets/worklet.js")).toBe(true);
	expect(
		checkLinks(
			winFiles,
			new Map([["/blog/post/index.html", new Set(["sec"])]]),
			[
				{ from: "/", value: "/blog/post#sec" },
				{ from: "/blog/post/", value: "/blog/post.md" },
				{ from: "/", value: "/assets/worklet.js", asset: true },
			],
			"",
		),
	).toEqual([]);
});
