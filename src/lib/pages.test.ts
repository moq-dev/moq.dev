import { expect, test } from "bun:test";
import { Glob } from "bun";
import { createServer } from "vite";

test("sitemap.xml lists every page file once, llms.txt its Markdown, and no 404", async () => {
	const vite = await createServer({
		server: { middlewareMode: true, watch: null },
		appType: "custom",
		optimizeDeps: { noDiscovery: true },
	});
	try {
		const sitemap: string = await (await (await vite.ssrLoadModule("/src/pages/sitemap.xml.ts")).GET()).text();
		const llms: string = await (await (await vite.ssrLoadModule("/src/pages/llms.txt.ts")).GET()).text();

		const root = new URL("../pages/", import.meta.url).pathname;
		const expected = [...new Glob("**/*.{astro,mdx}").scanSync(root)]
			.map((file) =>
				file
					.replace(/\.(astro|mdx)$/, "")
					.replace(/(^|\/)index$/, "")
					.replace(/\/$/, ""),
			)
			.filter((path) => path !== "404")
			.map((path) => (path ? `https://moq.dev/${path}/` : "https://moq.dev/"))
			.sort();

		const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort();
		expect(locs).toEqual(expected);

		const links = [...llms.matchAll(/^- \[.+\]\((https:\/\/moq\.dev\/\S*)\)/gm)].map((match) => match[1]).sort();
		const markdown = expected.map((url) =>
			url === "https://moq.dev/" ? "https://moq.dev/index.md" : url.replace(/\/$/, ".md"),
		);
		expect(links).toEqual(markdown.sort());
		expect(llms).toContain("- [doc.moq.dev](https://doc.moq.dev/llms.txt)");
	} finally {
		await vite.close();
	}
});
