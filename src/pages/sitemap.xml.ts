import { pages } from "../lib/pages";
import { day } from "../lib/schema";

const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function GET() {
	// Only blog posts carry a date; any other page's lastmod would be a guess, and search engines
	// stop trusting a sitemap's lastmod once they catch it wrong.
	const urls = pages().map((page) => {
		const modified = page.blog && page.date ? `<lastmod>${day(page.updated ?? page.date)}</lastmod>` : "";
		return `<url><loc>${xml(page.url)}</loc>${modified}</url>`;
	});

	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
		{ headers: { "content-type": "application/xml; charset=utf-8" } },
	);
}
