// Every blog post as Astro compiled it, newest first, for the pages that list them. src/lib/pages.ts reads the
// sources instead, since sitemap.xml and llms.txt also cover the pages that aren't posts.

export interface Post {
	frontmatter: {
		title: string;
		description: string;
		author: string;
		date: string;
		cover: string;
		coverFit?: "cover" | "contain";
	};
	url: string;
}

export const posts = Object.values(import.meta.glob<Post>("../pages/blog/*.mdx", { eager: true })).sort(
	(a, b) => Date.parse(b.frontmatter.date) - Date.parse(a.frontmatter.date),
);

/** A post's date as its card shows it, such as "Dec 8, 2026". */
export const shortDate = (date: string) =>
	new Date(date).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
