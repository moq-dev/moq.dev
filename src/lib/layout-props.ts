import { parse } from "@astrojs/compiler-rs";

interface Attribute {
	type: string;
	name?: { name: string };
	value?: { type: string; value?: unknown; expression?: { type: string; value?: unknown } } | null;
}

interface Element {
	type: string;
	openingElement: { name: { type: string; name?: string }; attributes: Attribute[] };
}

/**
 * The title and description an .astro page passes to its layout, the first component at the root of its template.
 * Astro's own parser reads them, so they match the page: like Astro, this leaves HTML entities in props undecoded.
 * Throws on a value only known when the page renders.
 */
export function layoutProps(file: string, source: string): { title?: string; description?: string } {
	const { ast, diagnostics } = parse(source);
	const error = diagnostics.find((d) => d.severity === "error");
	if (error) throw new Error(`pages: ${file} does not parse: ${error.text}`);

	const layout = (ast.body as Element[]).find(
		(node) => node.type === "JSXElement" && /^[A-Z]/.test(node.openingElement.name.name ?? ""),
	);
	if (!layout) throw new Error(`pages: ${file} has no layout component at the root of its template`);

	const props: { title?: string; description?: string } = {};
	for (const { type, name, value } of layout.openingElement.attributes) {
		if (type === "JSXSpreadAttribute")
			throw new Error(`pages: ${file} spreads props into its layout, which could hide its title`);
		const key = name?.name;
		if (key !== "title" && key !== "description") continue;
		const literal = value?.type === "JSXExpressionContainer" ? value.expression : value;
		if (literal?.type !== "Literal" || typeof literal.value !== "string") {
			throw new Error(`pages: ${file} must pass its ${key} as a string literal`);
		}
		props[key] = literal.value;
	}
	return props;
}
