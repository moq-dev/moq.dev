// Schema.org JSON-LD for the page head, so answer engines can attribute and date a page from markup alone.

import { SITE, SITE_DESCRIPTION } from "./site";

/** Post authors by their frontmatter handle, each linked to a profile that identifies them. */
const AUTHORS: Record<string, { name: string; url: string }> = {
	kixelated: { name: "kixelated", url: "https://github.com/kixelated" },
};

export interface Post {
	url: string;
	title: string;
	description: string;
	/** Absolute URL of the post's social card. */
	image: string;
	author: string;
	/** Frontmatter `date:`, as a YAML date or a string. */
	date: Date | string;
	/** Frontmatter `updated:`, when the post was meaningfully revised. */
	updated?: Date | string;
}

/** A frontmatter date as `YYYY-MM-DD`, throwing on anything unparseable. */
export function day(value: Date | string): string {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) throw new Error(`schema: invalid date ${String(value)}`);
	return date.toISOString().slice(0, 10);
}

/**
 * The JSON-LD graph for a page, ready for a `<script>` body: the site and its organization,
 * plus the post when there is one. `<` is escaped so a value can never close the tag.
 */
export function jsonLd(post?: Post): string {
	const organization = {
		"@type": "Organization",
		"@id": `${SITE}/#organization`,
		name: "Media over QUIC",
		url: `${SITE}/`,
		logo: `${SITE}/layout/favicon.png`,
		sameAs: ["https://github.com/moq-dev", "https://discord.moq.dev"],
	};
	const website = {
		"@type": "WebSite",
		"@id": `${SITE}/#website`,
		name: "Media over QUIC",
		url: `${SITE}/`,
		description: SITE_DESCRIPTION,
		publisher: { "@id": organization["@id"] },
	};
	const graph: object[] = [website, organization];

	if (post) {
		const author = AUTHORS[post.author];
		if (!author) throw new Error(`schema: unknown author ${post.author}, add them to AUTHORS`);
		const published = day(post.date);
		const modified = post.updated === undefined ? published : day(post.updated);
		if (modified < published)
			throw new Error(`schema: ${post.url} is updated ${modified} before its date ${published}`);

		graph.push({
			"@type": "BlogPosting",
			"@id": `${post.url}#post`,
			url: post.url,
			mainEntityOfPage: post.url,
			headline: post.title,
			description: post.description,
			image: post.image,
			author: { "@type": "Person", ...author },
			publisher: { "@id": organization["@id"] },
			isPartOf: { "@id": website["@id"] },
			datePublished: published,
			dateModified: modified,
		});
	}

	return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}
