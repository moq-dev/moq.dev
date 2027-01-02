import { expect, test } from "bun:test";
import { join } from "node:path";
import { transform } from "@astrojs/compiler-rs";
import { Glob } from "bun";
import { createServer } from "vite";
import { layoutProps } from "./layout-props";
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

		const links = [...llms.matchAll(/^- \[.+?\]\((https:\/\/moq\.dev\/[^)]+)\)/gm)].map((match) => match[1]);
		const markdown = expected.map((url) =>
			url === "https://moq.dev/" ? "https://moq.dev/index.md" : url.replace(/\/$/, ".md"),
		);
		expect(links.sort()).toEqual([...markdown, "https://moq.dev/llms-full.txt"].sort());

		const [, docs, overview, cases, demos, optional] = llms.split(/^## /m);
		expect(docs).toStartWith("Docs\n");
		expect(docs).toContain("- [doc.moq.dev](https://doc.moq.dev/llms.txt)");
		expect(docs).toContain("](https://moq.dev/llms-full.txt)");
		for (const path of [
			"llms-full.txt",
			"setup/agent.md",
			"lib/js.md",
			"concept/transport.md",
			"concept/standard.md",
			"concept/use-case/compare.md",
			"lib.md",
			"bin/cli.md",
		])
			expect(docs).toContain(`](https://doc.moq.dev/${path}): `);
		expect(overview).toStartWith("Overview & Explainer\n");
		expect(overview).toContain("](https://moq.dev/index.md)");
		expect(overview).toContain("](https://moq.dev/huh.md)");
		expect(cases).toStartWith("Use Cases\n");
		expect(cases).toContain("](https://moq.dev/robotics.md)");
		expect(demos).toStartWith("Live Demos\n");
		expect(demos).toContain("](https://moq.dev/demo.md)");
		expect(optional).toMatch(/^Optional\n\n.*current APIs.*https:\/\/doc\.moq\.dev/);
		const dated = [...optional.matchAll(/\]\((https:\/\/moq\.dev\/blog\/[^)]+)\) \(\d{4}-\d{2}-\d{2}\)/g)];
		expect(dated.map((m) => m[1]).sort()).toEqual(markdown.filter((link) => link.includes("/blog/")).sort());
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

const props = (source: string) => layoutProps("test.astro", source);

test("an .astro page's title and description come only from its root layout", () => {
	const source = `---
const decoy = '<Layout title="wrong" description="wrong">';
---
<!-- <Layout title="wrong" description="wrong" /> -->
<style>a[title="wrong"] { color: red }</style>
<Layout cover={wide > 1 ? \`" title="wrong"\` : "/>"} data-title="wrong" title='Say "hi"'
	description="Two
lines"
>
	<a title="wrong">x</a><iframe title="wrong"></iframe><Card title="wrong" description="wrong" />
</Layout>`;
	expect(props(source)).toEqual({ title: 'Say "hi"', description: "Two\nlines" });
	expect(props('<Layout bare><a title="wrong" description="wrong" /></Layout>')).toEqual({});
	expect(props('<Layout title={"Say \\"hi\\""} description="" />')).toEqual({ title: 'Say "hi"', description: "" });
});

test("an .astro page's entities read as Astro passes them, undecoded", () => {
	const source = '<Layout title="Q&amp;A" />';
	expect(transform(source).code).toContain('"title": "Q&amp;A"');
	expect(props(source)).toEqual({ title: "Q&amp;A" });
});

test("an .astro page without a readable layout fails", () => {
	for (const source of [
		"<Layout title={title} />",
		"<Layout title />",
		'<Layout title="a" description={`b`} />',
		'<Layout title="a" {...rest} />',
		'<Layout title="a',
		'<div title="a"><Layout title="b" /></div>',
		"",
	]) {
		expect(() => props(source)).toThrow("test.astro");
	}
	expect(() => props('<Layout title="a" /><p class={')).toThrow("test.astro does not parse");
});

test("any title and description survive quoting, decoys, and attribute order", () => {
	// A seeded generator, so a failure reproduces.
	let seed = 11;
	const random = (n: number) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return Math.floor((seed / 2 ** 32) * n);
	};
	const pieces = [
		"a",
		" ",
		"\n",
		"<",
		">",
		"/>",
		"{",
		"}",
		"&",
		"\\",
		"`",
		"'",
		'"',
		"---",
		"<!--",
		"é",
		' title="no"',
	];
	const text = () => Array.from({ length: random(9) }, () => pieces[random(pieces.length)]).join("");
	const quote = (value: string) => {
		const forms = [`{${JSON.stringify(value)}}`];
		if (!value.includes('"')) forms.push(`"${value}"`);
		if (!value.includes("'")) forms.push(`'${value}'`);
		return forms[random(forms.length)];
	};
	for (let round = 0; round < 1000; round++) {
		const want = { title: text(), description: text() };
		const attributes = [
			`title=${quote(want.title)}`,
			`description=${quote(want.description)}`,
			`cover=${quote(text())}`,
			`data={x > 1 ? ${JSON.stringify(text())} : {}}`,
			"bare",
		];
		for (let i = attributes.length - 1; i > 0; i--) {
			const j = random(i + 1);
			[attributes[i], attributes[j]] = [attributes[j], attributes[i]];
		}
		const source = `---\nconst s = ${JSON.stringify(text())};\n---\n<Layout ${attributes.join("\n\t")}><a title=${quote(text())} /></Layout>`;
		expect(props(source), source).toEqual(want);
	}
});
