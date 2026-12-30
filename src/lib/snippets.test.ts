import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type PackageManifest = {
	name: string;
	version: string;
	exports?: Record<string, unknown>;
};

type Snippet = {
	page: string;
	text: string;
};

const root = join(import.meta.dirname, "..", "..", "");
const pages = ["index.astro", "demo.mdx", "watch.mdx", "publish.mdx"] as const;
const packageForElement: Record<string, string> = {
	"moq-watch": "@moq/watch",
	"moq-publish": "@moq/publish",
	"moq-publish-ui": "@moq/publish",
};
const importForElement: Record<string, string> = {
	"moq-watch": "@moq/watch/element",
	"moq-publish": "@moq/publish/element",
	"moq-publish-ui": "@moq/publish/ui",
};

function decodeHtml(text: string): string {
	const entities: Record<string, string> = {
		amp: "&",
		apos: "'",
		gt: ">",
		lt: "<",
		quot: '"',
	};
	return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (match, decimal, hexadecimal, named) => {
		if (decimal) return String.fromCodePoint(Number(decimal));
		if (hexadecimal) return String.fromCodePoint(Number.parseInt(hexadecimal, 16));
		return entities[named.toLowerCase()] ?? match;
	});
}

function extractSnippets(page: string, source: string): Snippet[] {
	if (page === "index.astro") {
		const snippets = [...source.matchAll(/<code\b[^>]*>([\s\S]*?)<\/code>/gi)]
			.map((match) => decodeHtml(match[1].replace(/<[^>]*>/g, "")))
			.filter((text) => text.includes("<moq-"));
		return snippets.map((text) => ({ page, text }));
	}

	return [...source.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((match) => ({ page, text: match[1] }));
}

function packageManifest(name: string): PackageManifest {
	return JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")) as PackageManifest;
}

function packageEntry(manifest: PackageManifest, subpath: string): Record<string, string> | undefined {
	const key = subpath ? `./${subpath}` : ".";
	const entry = manifest.exports?.[key];
	return typeof entry === "object" && entry !== null ? (entry as Record<string, string>) : undefined;
}

function packageExport(manifest: PackageManifest, subpath: string): boolean {
	return packageEntry(manifest, subpath) !== undefined;
}

function installedMinor(name: string): string {
	const version = packageManifest(name).version.match(/^\d+\.(\d+)/);
	if (!version) throw new Error(`${name} has an invalid installed version`);
	return version[1];
}

function elementDefinition(name: string): { packageName: string; observed: Set<string>; source: string } {
	const packageName = packageForElement[name];
	if (!packageName) throw new Error(`No package mapping for <${name}>`);
	const specifier = importForElement[name];
	const manifest = packageManifest(packageName);
	const subpath = specifier.slice(packageName.length + 1);
	if (!packageExport(manifest, subpath)) throw new Error(`${specifier} is not exported by ${packageName}`);
	const entry = packageEntry(manifest, subpath);
	if (!entry?.default || !entry.types) throw new Error(`${specifier} has no JavaScript and TypeScript exports`);
	const source = readFileSync(join(root, "node_modules", packageName, entry.default), "utf8");
	const registered = new RegExp(`customElements\\.define\\(["']${name}["']`).test(source);
	if (!registered) throw new Error(`${specifier} does not register <${name}>`);
	const declaration = readFileSync(join(root, "node_modules", packageName, entry.types), "utf8");
	const observedBlock = declaration.match(/OBSERVED[^[]*\[([^\]]*)\]/)?.[1] ?? "";
	const observed = new Set<string>([...observedBlock.matchAll(/["']([^"']+)["']/g)].map((attribute) => attribute[1]));
	return { packageName, observed, source };
}

const sources = Object.fromEntries(
	pages.map((page) => [page, readFileSync(join(root, "src/pages", page), "utf8")]),
) as Record<(typeof pages)[number], string>;
const snippets = pages.flatMap((page) => extractSnippets(page, sources[page]));

for (const page of pages) {
	test(`${page} contains a copy-paste snippet`, () => {
		expect(snippets.filter((snippet) => snippet.page === page).length).toBeGreaterThan(0);
	});
}

test("every esm.sh @moq import is an installed package export", () => {
	for (const snippet of snippets) {
		for (const match of snippet.text.matchAll(/https:\/\/esm\.sh\/@moq\/([\w-]+)(?:\/([\w./-]+))?/g)) {
			const [, packagePart, subpath = ""] = match;
			const packageName = `@moq/${packagePart}`;
			const manifest = packageManifest(packageName);
			expect(packageExport(manifest, subpath), `${snippet.page}: ${match[0]}`).toBe(true);
		}
	}
});

test("custom element tags and attributes match their installed definitions", () => {
	const definitions = new Map<string, ReturnType<typeof elementDefinition>>();
	for (const snippet of snippets) {
		const imports = new Set(
			[...snippet.text.matchAll(/https:\/\/esm\.sh\/(@moq\/[\w-]+(?:\/[\w./-]+)?)/g)].map((match) => match[1]),
		);
		for (const match of snippet.text.matchAll(/<(moq-[\w-]+)\b([^>]*)>/g)) {
			const [, name, attributes] = match;
			const definition = definitions.get(name) ?? elementDefinition(name);
			definitions.set(name, definition);
			if (imports.size > 0)
				expect(imports.has(importForElement[name]), `${snippet.page}: <${name}> needs ${importForElement[name]}`).toBe(
					true,
				);
			for (const attribute of attributes.matchAll(/([:\w-]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)) {
				expect(
					definition.observed.has(attribute[1]),
					`${snippet.page}: <${name}> has unsupported ${attribute[1]}`,
				).toBe(true);
			}
		}
	}
});

test("live moq-cli version pins match the installed @moq packages", () => {
	const minors = new Set([installedMinor("@moq/watch"), installedMinor("@moq/publish")]);
	const recipes = sources["demo.mdx"];
	const pins = [
		...[...recipes.matchAll(/cargo install moq-cli\s+--version\s+["']?~?0\.(\d+)/g)].map((match) => match[1]),
		...[...recipes.matchAll(/\b(0\.\d+)\s+installer\b/g)].map((match) => match[1].slice(2)),
	];
	expect(pins.length).toBeGreaterThan(0);
	for (const minor of pins)
		expect(minors.has(minor), `moq-cli pin is 0.${minor}, installed packages are ${[...minors]}`).toBe(true);
});
