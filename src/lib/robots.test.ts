import { expect, test } from "bun:test";
import { headersFor } from "./robots";

const astro = "/_astro/*\n\tCache-Control: public, max-age=31536000, immutable\n";

/** Each rule's path pattern and headers, as Cloudflare reads `_headers`. */
const rules = (file: string) =>
	file
		.split("\n")
		.filter((line) => line.trim() && !line.startsWith("#"))
		.reduce<[string, string[]][]>((acc, line) => {
			if (line.startsWith("\t")) acc[acc.length - 1]?.[1].push(line.trim());
			else acc.push([line, []]);
			return acc;
		}, []);

test("live builds ship their headers unchanged", () => {
	expect(headersFor("live", astro)).toBe(astro);
	expect(headersFor("live", "")).toBe("");
});

test("staging builds keep their rules and mark every path noindex", () => {
	expect(rules(headersFor("staging", astro))).toEqual([
		["/_astro/*", ["Cache-Control: public, max-age=31536000, immutable"]],
		["/*", ["X-Robots-Tag: noindex"]],
	]);
	expect(rules(headersFor("staging", ""))).toEqual([["/*", ["X-Robots-Tag: noindex"]]]);
});
