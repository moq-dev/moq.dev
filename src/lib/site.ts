export const SITE = "https://moq.dev";

/** Where a page's Markdown version lives, such as `/blog/rind.md` for `/blog/rind/` and `/index.md` for `/`. */
export function markdownPath(pathname: string): string {
	return `${pathname.replace(/\/$/, "") || "/index"}.md`;
}

/** What the layout and llms.txt say about the site when a page has no description of its own. */
export const SITE_DESCRIPTION =
	"Real-time latency and massive scale. The open standard for streaming live video, audio, and whatever you want over QUIC.";
