// Every public page of moq.dev, read at build time so sitemap.xml and llms.txt list the same
// pages and a new one lands in both without an edit here. URLs end in a slash, as the layout declares them canonical.

import { parseFrontmatter } from "astro/markdown";
import { SITE, SITE_DESCRIPTION } from "./site";

const sources = import.meta.glob<string>("../pages/**/*.{astro,mdx}", {
	eager: true,
	query: "?raw",
	import: "default",
});

export interface Page {
	url: string;
	title: string;
	description?: string;
	/** Publication date, used to order blog posts. */
	date?: string;
	/** Frontmatter `updated:`, set when a post was meaningfully revised. */
	updated?: string;
	blog: boolean;
}

// An optional frontmatter value, which must be a string or, for dates, a YAML date.
// A date keeps its full timestamp so same-day posts still sort by time; outputs trim it to the day.
function text(value: unknown): string | undefined {
	if (value === undefined || value === null || value === "") return undefined;
	if (value instanceof Date) return value.toISOString();
	if (typeof value !== "string") throw new Error(`pages: expected a string, got ${JSON.stringify(value)}`);
	return value;
}

// A page built from a component passes its title and description as props.
function prop(source: string, key: string): string | undefined {
	const value = source.match(new RegExp(`\\s${key}="((?:[^"\\\\]|\\\\.)*)"`, "m"))?.[1];
	return value === undefined ? undefined : JSON.parse(`"${value}"`);
}

/** The home page, the other pages by path, then the blog posts newest first. */
export function pages(): Page[] {
	const found = Object.entries(sources).flatMap(([file, source]): Page[] => {
		const path = file.slice("../pages".length).replace(/\.(astro|mdx)$/, "");
		if (path === "/404" || path === "/index") return [];

		// Astro's own YAML parse, so this reads every value as the page itself does.
		const data: Record<string, unknown> | undefined = file.endsWith(".mdx")
			? parseFrontmatter(source).frontmatter
			: undefined;
		const title = data ? text(data.title) : prop(source, "title");
		if (!title) throw new Error(`pages: ${file} has no title`);

		return [
			{
				url: `${SITE}${path.replace(/\/index$/, "")}/`,
				title,
				description: data ? text(data.description) : prop(source, "description") || undefined,
				date: text(data?.date),
				updated: text(data?.updated),
				blog: path.startsWith("/blog/") && path !== "/blog/index",
			},
		];
	});

	const byUrl = (a: Page, b: Page) => a.url.localeCompare(b.url);
	const others = found.filter((page) => !page.blog).sort(byUrl);
	const posts = found
		.filter((page) => page.blog)
		.sort((a, b) => Date.parse(b.date ?? "") - Date.parse(a.date ?? "") || byUrl(a, b));

	return [
		{ url: `${SITE}/`, title: "Media over QUIC", description: SITE_DESCRIPTION, blog: false },
		...others,
		...posts,
	];
}
