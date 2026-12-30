import { expect, test } from "bun:test";
import { markdown } from "./markdown";

const page = (main: string, title = "Page - Media over QUIC") =>
	`<!doctype html><html><head><title>${title}</title></head><body><header><a href="/">nav</a></header><main>${main}</main><footer>footer</footer></body></html>`;
const url = new URL("https://moq.dev/blog/post/");

test("converts only the main content", () => {
	expect(markdown(page("<h1>Post</h1><p>Hello <strong>there</strong>.</p>"), url)).toBe("# Post\n\nHello **there**.\n");
});

test("resolves links and images against the page", () => {
	const md = markdown(page('<h1>Post</h1><a href="../other">other</a> <img src="cat.svg" alt="A cat">'), url);
	expect(md).toContain("[other](https://moq.dev/blog/other)");
	expect(md).toContain("![A cat](https://moq.dev/blog/post/cat.svg)");
});

test("keeps section links on the serving host", () => {
	expect(markdown(page('<h1>Post</h1><a href="#quic">QUIC</a>'), url)).toContain("[QUIC](/blog/post/#quic)");
});

test("drops controls, decorations, hidden elements, and comments", () => {
	const md = markdown(
		page(
			'<h1>Post</h1><button>play</button><span aria-hidden="true">·</span><p hidden>secret</p><!--x--><a href="/a"><img src="/i.svg" alt=""></a><p>kept</p>',
		),
		url,
	);
	expect(md).toBe("# Post\n\nkept\n");
});

test("keeps a diagram's summary and data without the animation or live status", () => {
	const md = markdown(
		page(`<h1>Post</h1><figure><figcaption class="sr-only">Summary</figcaption>
			<div data-md-ignore><p>Count: 0</p></div><p aria-live="polite">Press play</p>
			<details><summary>Data</summary><table><tr><th>Rate</th></tr><tr><td>1</td></tr></table></details></figure>`),
		url,
	);
	expect(md).toContain("Summary");
	expect(md).toContain("Data");
	expect(md).toContain("| Rate |");
	expect(md).not.toContain("Count");
	expect(md).not.toContain("Press play");
});

test("keeps tables", () => {
	const md = markdown(page("<h1>Post</h1><table><tr><th>a</th></tr><tr><td>1</td></tr></table>"), url);
	expect(md).toContain("| a |\n| - |\n| 1 |");
});

test("titles a page without a heading", () => {
	expect(markdown(page("<p>text</p>", "Watch - Media over QUIC"), url)).toBe("# Watch - Media over QUIC\n\ntext\n");
});

test("titles a page whose only `# ` line is code", () => {
	const md = markdown(page("<pre><code># install deps</code></pre>", "Watch - Media over QUIC"), url);
	expect(md.startsWith("# Watch - Media over QUIC\n")).toBe(true);
});

test("separates the parts of a link", () => {
	const md = markdown(page('<h1>Post</h1><a href="/r"><span>In prod</span><span>Boats</span></a>'), url);
	expect(md).toContain("[In prod Boats](https://moq.dev/r)");
});

test("rejects a page without content", () => {
	expect(() => markdown("<html><body><p>no main</p></body></html>", url)).toThrow();
	expect(() => markdown(page('<div aria-hidden="true">only decoration</div>'), url)).toThrow();
});

test("keeps a code block's language", () => {
	const md = markdown(page('<h1>Post</h1><pre data-language="toml"><code>a = 1</code></pre>'), url);
	expect(md).toContain("```toml\na = 1\n```");
});

test("handles seeded valid HTML while pruning ignored content and resolving links", () => {
	let seed = 0x5eed_ad00;
	const index = (length: number) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return Math.floor((seed / 2 ** 32) * length);
	};
	const choose = <T>(items: readonly T[]) => items[index(items.length)];

	for (let round = 0; round < 100; round++) {
		const ignored = () => {
			let html = choose([
				"<span aria-hidden='true'>SECRET</span>",
				"<span data-md-ignore>SECRET</span>",
				"<span aria-live='polite'>SECRET</span>",
				"<span hidden>SECRET</span>",
				"<span><img src='/SECRET' alt=''></span>",
			]);
			for (let n = choose([0, 1, 2, 3]); n > 0; n--) {
				const tag = choose(["span", "strong", "em"]);
				html = `<${tag}>${html}</${tag}>`;
			}
			return html;
		};
		const control = choose([
			"<button><span>SECRET</span></button>",
			"<select><option>SECRET</option></select>",
			"<textarea>SECRET</textarea>",
		]);
		const base = new URL(`https://moq.dev/blog/post-${round}/`);
		const [href, expected] = choose([
			["../other", "https://moq.dev/blog/other"],
			["./doc", `${base.href}doc`],
			["/root?q=1#section", "https://moq.dev/root?q=1#section"],
			["https://cdn.example/a", "https://cdn.example/a"],
			["#section", `${base.pathname}#section`],
		]);
		const language = choose(["javascript", "rust", "toml", ""]);
		const main = [
			`<fieldset><label>SECRET${control}</label></fieldset>`,
			`<div>${control}</div>`,
			`<a href="${href}">link${ignored()}</a>`,
			`<a href="/SECRET">${ignored()}</a>`,
			`<pre${language ? ` data-language="${language}"` : ""}><code>sample${ignored()}</code></pre>`,
			`<table><tr><th>key</th></tr><tr><td>${ignored()}val</td></tr></table>`,
		];
		const blocks = [];
		while (main.length) blocks.push(...main.splice(index(main.length), 1));
		const html = page(blocks.join("\n"));
		const md = markdown(html, base);
		expect(md, html).not.toContain("SECRET");
		expect(md, html).toContain(`[link](${expected})`);
		expect(md, html).toContain(`\`\`\`${language}\nsample`);
		expect(md, html).toContain("| key |\n| --- |\n| val |");
	}
});
