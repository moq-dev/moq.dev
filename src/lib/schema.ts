// Schema.org JSON-LD for the page head, so answer engines can attribute and date a page from markup alone.

import { homepage } from "../socials";
import { SITE, SITE_DESCRIPTION } from "./site";

/** Post authors by their frontmatter handle, each linked to the page their byline links. */
export const AUTHORS = new Map([["kixelated", { name: "kixelated", url: homepage }]]);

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

/** A frontmatter date as a `Date`, throwing on anything unparseable. */
function parse(value: Date | string): Date {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) throw new Error(`schema: invalid date ${String(value)}`);
	return date;
}

/** A frontmatter date as `YYYY-MM-DD`, throwing on anything unparseable. */
export function day(value: Date | string): string {
	return parse(value).toISOString().slice(0, 10);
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
		const author = AUTHORS.get(post.author);
		if (!author) throw new Error(`schema: unknown author ${post.author}, add them to AUTHORS`);
		const date = parse(post.date);
		const updated = post.updated === undefined ? date : parse(post.updated);
		// Compare full timestamps: an update hours before publishing still lands on the same day.
		if (updated < date)
			throw new Error(`schema: ${post.url} is updated ${updated.toISOString()} before its date ${date.toISOString()}`);
		const published = day(date);
		const modified = day(updated);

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
