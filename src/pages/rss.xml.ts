import rss from "@astrojs/rss";
import { posts } from "../lib/posts";
import { SITE } from "../lib/site";

export function GET() {
	return rss({
		title: "moq.dev | Blog",
		description: "Latest posts about Media over QUIC and real-time media streaming",
		site: `${SITE}/`,
		items: posts.map(({ frontmatter, url }) => ({
			title: frontmatter.title,
			description: frontmatter.description,
			author: frontmatter.author,
			pubDate: new Date(frontmatter.date),
			link: url,
		})),
		customData: "<language>en-us</language>",
	});
}
