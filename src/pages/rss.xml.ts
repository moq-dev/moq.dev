import rss from "@astrojs/rss";
import { SITE } from "../lib/site";

interface Post {
	frontmatter: { title: string; description: string; author: string; date: string };
	url: string;
}

export function GET() {
	const posts = Object.values(import.meta.glob<Post>("./blog/*.mdx", { eager: true }));

	return rss({
		title: "moq.dev | Blog",
		description: "Latest posts about Media over QUIC and real-time media streaming",
		site: `${SITE}/`,
		items: posts
			.map(({ frontmatter, url }) => ({
				title: frontmatter.title,
				description: frontmatter.description,
				author: frontmatter.author,
				pubDate: new Date(frontmatter.date),
				link: url,
			}))
			// Newest first.
			.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime()),
		customData: "<language>en-us</language>",
	});
}
