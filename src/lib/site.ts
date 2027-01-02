export const SITE = "https://moq.dev";

/** Application pages grouped together in the navigation and llms.txt. */
export const USE_CASE_PATHS = ["/robotics", "/distribution", "/contribution", "/ai", "/interactive", "/conferencing"];

/** Where a page's Markdown version lives, such as `/blog/rind.md` for `/blog/rind/` and `/index.md` for `/`. */
export function markdownPath(pathname: string): string {
	// Collapse empty segments: a result starting with `//` would name another host.
	return `/${pathname.split("/").filter(Boolean).join("/") || "index"}.md`;
}

/**
 * Whether the Worker runs before the assets for a path, so it can negotiate Markdown: `/` and every dotless path
 * starting with a letter. wrangler.jsonc's `run_worker_first` spells this out as patterns; worker/index.test.ts holds
 * the two together.
 */
export function workerFirst(pathname: string): boolean {
	return pathname === "/" || /^\/[a-z][^.]*$/.test(pathname);
}

/** What the layout and llms.txt say about the site when a page has no description of its own. */
export const SITE_DESCRIPTION =
	"Real-time latency and massive scale. The open standard for streaming live video, audio, and whatever you want over QUIC.";
