import { expect, test } from "bun:test";
import { transform } from "@astrojs/compiler-rs";
import { layoutProps } from "./layout-props";
import { jsonLd, type Post } from "./schema";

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
