// The Markdown version of a built page, for agents that ask for one (see worker/index.ts).
// It converts the built HTML rather than the sources, so .astro pages are covered and the
// text matches what a reader sees.

import type { Element, Nodes, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import { toMdast } from "hast-util-to-mdast";
import type { Nodes as MdNodes } from "mdast";
import { gfmToMarkdown } from "mdast-util-gfm";
import { toMarkdown } from "mdast-util-to-markdown";

// Attributes holding a URL, resolved against the page so the Markdown reads the same at its own URL.
const URLS: Record<string, string[]> = { a: ["href"], img: ["src"], video: ["src", "poster"], source: ["src"] };

/** The page's `<main>` as Markdown, with links made absolute against `url` (section links root-relative). */
export function markdown(html: string, url: URL): string {
	const tree = fromHtml(html);
	const main = find(tree, (el) => el.tagName === "main");
	if (!main) throw new Error(`markdown: ${url.pathname} has no <main>`);
	prune(main, url);

	const root: Root = { type: "root", children: [main] };
	const doc = toMdast(root);
	const text = toMarkdown(doc, { extensions: [gfmToMarkdown()] }).trim();
	if (!text) throw new Error(`markdown: ${url.pathname} has no text`);

	// A page without its own heading still gets one, from the document title.
	const title = find(tree, (el) => el.tagName === "title")?.children[0];
	const heading = title?.type === "text" ? title.value.trim() : "";
	if (titled(doc) || !heading || doc.type !== "root") return `${text}\n`;
	doc.children.unshift({ type: "heading", depth: 1, children: [{ type: "text", value: heading }] });
	return `${toMarkdown(doc, { extensions: [gfmToMarkdown()] }).trim()}\n`;
}

function titled(node: MdNodes): boolean {
	return (node.type === "heading" && node.depth === 1) || ("children" in node && node.children.some(titled));
}

function find(node: Nodes, match: (el: Element) => boolean): Element | undefined {
	if (node.type === "element" && match(node)) return node;
	if (!("children" in node)) return undefined;
	for (const child of node.children) {
		const found = find(child, match);
		if (found) return found;
	}
	return undefined;
}

// Controls do nothing in a document, so the text on them is noise.
const CONTROLS = new Set(["button", "fieldset", "input", "select", "textarea", "template"]);

// Use data-md-ignore for interactive UI that belongs in HTML only. Keep accessible
// descriptions and static tables outside those elements so they carry over to Markdown.
function content(el: Element): boolean {
	const { ariaHidden, ariaLive, dataMdIgnore, hidden, alt } = el.properties;
	if (CONTROLS.has(el.tagName) || ariaHidden === "true" || hidden !== undefined) return false;
	if (ariaLive !== undefined || dataMdIgnore !== undefined) return false;
	return !(el.tagName === "img" && !alt);
}

// Drops comments and everything `content` rejects, then links left with nothing to click, and
// resolves relative URLs. A dropped element leaves a space, since it often separated words.
function prune(el: Element, url: URL) {
	el.children = el.children.flatMap((child) => {
		if (child.type === "comment") return [];
		if (child.type === "element" && !content(child)) return [{ type: "text" as const, value: " " }];
		return [child];
	});
	for (const child of el.children) if (child.type === "element") prune(child, url);
	el.children = el.children.filter((child) => child.type !== "element" || child.tagName !== "a" || !empty(child));

	// Markdown puts a link on one line, so the parts inside it, such as a card's heading and text
	// or items spaced by CSS, need a space between them or their words run together.
	if (el.tagName === "a") {
		el.children = el.children.flatMap((child, i) =>
			i > 0 && child.type === "element" && el.children[i - 1]?.type === "element"
				? [{ type: "text" as const, value: " " }, child]
				: [child],
		);
	}

	// Shiki labels a block's language on the `<pre>`, but hast-util-to-mdast reads it from the `<code>`'s class.
	const language = el.tagName === "pre" ? el.properties.dataLanguage : undefined;
	if (typeof language === "string") {
		for (const child of el.children) {
			if (child.type === "element" && child.tagName === "code") child.properties.className = [`language-${language}`];
		}
	}

	for (const attr of URLS[el.tagName] ?? []) {
		const value = el.properties[attr];
		if (typeof value !== "string" || !value) continue;
		// A section link stays on the host that served the Markdown, which for an unreleased page
		// is staging's preview: the page isn't on https://moq.dev yet.
		el.properties[attr] = value.startsWith("#") ? `${url.pathname}${value}` : new URL(value, url).toString();
	}
}

function empty(el: Element): boolean {
	return el.children.every(
		(child) =>
			(child.type === "text" && !child.value.trim()) ||
			(child.type === "element" && empty(child) && child.tagName !== "img"),
	);
}
