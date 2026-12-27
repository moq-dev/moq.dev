import { expect, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";
import { createServer } from "vite";
import { jsonLd, type Post } from "./schema";

test("sitemap.xml lists every page file once, llms.txt its Markdown, and no 404", async () => {
	const vite = await createServer({
		server: { middlewareMode: true, watch: null },
		appType: "custom",
		optimizeDeps: { noDiscovery: true },
	});
	try {
		const sitemap: string = await (await (await vite.ssrLoadModule("/src/pages/sitemap.xml.ts")).GET()).text();
		const llms: string = await (await (await vite.ssrLoadModule("/src/pages/llms.txt.ts")).GET()).text();

		const root = join(import.meta.dirname, "..", "pages");
		const expected = [...new Glob("**/*.{astro,mdx}").scanSync(root)]
			.map((file) =>
				file
					.replaceAll("\\", "/")
					.replace(/\.(astro|mdx)$/, "")
					.replace(/(^|\/)index$/, "")
					.replace(/\/$/, ""),
			)
			.filter((path) => path !== "404")
			.map((path) => (path ? `https://moq.dev/${path}/` : "https://moq.dev/"))
			.sort();

		const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort();
		expect(locs).toEqual(expected);

		// Blog posts, and only blog posts, carry a lastmod.
		const entries = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)];
		expect(entries.length).toBe(expected.length);
		for (const [, loc, lastmod] of entries) {
			if (/^https:\/\/moq\.dev\/blog\/[^/]+\/$/.test(loc)) expect(lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			else expect(lastmod).toBeUndefined();
		}

		const links = [...llms.matchAll(/^- \[.+\]\((https:\/\/moq\.dev\/\S*)\)/gm)].map((match) => match[1]).sort();
		const markdown = expected.map((url) =>
			url === "https://moq.dev/" ? "https://moq.dev/index.md" : url.replace(/\/$/, ".md"),
		);
		expect(links).toEqual(markdown.sort());
		expect(llms).toContain("- [doc.moq.dev](https://doc.moq.dev/llms.txt)");
		// The questions agents ask before recommending MoQ, each answered by the docs' Markdown.
		for (const doc of ["lib/js", "concept/transport", "concept/standard", "concept/use-case/compare"])
			expect(llms).toContain(`](https://doc.moq.dev/${doc}.md): `);
	} finally {
		await vite.close();
	}
});

const post: Post = {
	url: "https://moq.dev/blog/example/",
	title: "Example </script>",
	description: "An example post.",
	image: "https://moq.dev/og/blog/example.png",
	author: "kixelated",
	date: new Date("2026-01-02"),
};

test("every page's JSON-LD names the site and its organization", () => {
	const { "@context": context, "@graph": graph } = JSON.parse(jsonLd());
	expect(context).toBe("https://schema.org");
	expect(graph.map((node: { "@type": string }) => node["@type"])).toEqual(["WebSite", "Organization"]);
	expect(graph[0]).toMatchObject({ name: "Media over QUIC", url: "https://moq.dev/" });
});

test("a blog post's JSON-LD dates and attributes it, falling back to its publish date", () => {
	const script = jsonLd(post);
	expect(script).not.toContain("</script>");

	const posting = JSON.parse(script)["@graph"][2];
	expect(posting).toMatchObject({
		"@type": "BlogPosting",
		headline: post.title,
		description: post.description,
		image: post.image,
		author: { "@type": "Person", name: "kixelated", url: "https://kixel.me" },
		datePublished: "2026-01-02",
		dateModified: "2026-01-02",
	});

	expect(JSON.parse(jsonLd({ ...post, updated: "2026-03-04" }))["@graph"][2].dateModified).toBe("2026-03-04");
});

test("a blog post's JSON-LD rejects an update before publishing and an unknown author", () => {
	expect(() => jsonLd({ ...post, updated: "2026-01-01" })).toThrow("before its date");
	expect(() => jsonLd({ ...post, date: "2026-01-02T18:00:00Z", updated: "2026-01-02T09:00:00Z" })).toThrow(
		"before its date",
	);
	expect(() => jsonLd({ ...post, author: "nobody" })).toThrow("unknown author");
	expect(() => jsonLd({ ...post, author: "constructor" })).toThrow("unknown author");
	expect(() => jsonLd({ ...post, date: "someday" })).toThrow("invalid date");
});
