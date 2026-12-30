// Check URLs against the exact file inventory. Never turn a URL supplied by a page into a filesystem read.
import { SITE } from "../src/lib/site";

export type Reference = { from: string; value: string; asset?: boolean };

export function route(file: string) {
	return file.endsWith("/index.html") ? file.slice(0, -"index.html".length) : file.replace(/\.html$/, "");
}

function local(url: URL) {
	return url.origin === SITE || url.origin === "https://new.moq.dev";
}

function decode(value: string, decoder = decodeURI) {
	try {
		return decoder(value);
	} catch {
		return undefined;
	}
}

/** Support the site's literal redirects and trailing splats to external sites. Fail closed on new syntax. */
function redirects(text: string, paths: Map<string, string>, errors: string[]) {
	const rules = new Map<string, URL>();
	const externalPrefixes: string[] = [];
	for (const [i, line] of text.split("\n").entries()) {
		const rule = line.trim();
		if (!rule || rule.startsWith("#")) continue;
		const [source, target, status, ...extra] = rule.split(/\s+/);
		const url = URL.parse(target, SITE);
		const wildcard = source.endsWith("/*");
		const prefix = wildcard ? source.slice(0, -1) : source;
		const path = decode(prefix);
		const label = `_redirects:${i + 1}: ${rule}`;
		if (
			!/^\/(?!\/)[^*?#:\\]*$/.test(prefix) ||
			URL.parse(prefix, SITE)?.pathname !== prefix ||
			!path ||
			!url ||
			!/^(?:\/(?!\/)|https:\/\/)/.test(target) ||
			/[\\*]/.test(target) ||
			(wildcard ? local(url) || !url.pathname.endsWith("/:splat") : target.includes(":splat")) ||
			!["301", "302", "303", "307", "308"].includes(status) ||
			extra.length
		) {
			errors.push(`${label}: unsupported redirect syntax`);
			continue;
		}
		if (rules.has(path) || externalPrefixes.includes(path)) errors.push(`${label}: duplicate source`);
		if (wildcard ? Array.from(paths.keys()).some((p) => p.startsWith(path)) : paths.has(path))
			errors.push(`${label}: shadows a built path`);
		if (wildcard) externalPrefixes.push(path);
		else rules.set(path, url);
	}
	return { rules, externalPrefixes };
}

export function checkLinks(files: Set<string>, ids: Map<string, Set<string>>, refs: Reference[], config: string) {
	const errors: string[] = [];
	const paths = new Map<string, string>();
	for (const file of files) {
		if (file === "/_headers" || file === "/_redirects") continue;
		paths.set(file, file);
		if (file.endsWith(".html")) {
			const path = route(file);
			paths.set(path, file);
			if (path !== "/" && path.endsWith("/")) paths.set(path.slice(0, -1), file);
		}
	}
	const { rules, externalPrefixes } = redirects(config, paths, errors);

	function check({ from, value, asset }: Reference) {
		const label = `${from}: ${JSON.stringify(value)}`;
		let url = URL.parse(value, new URL(from, SITE));
		if (!value.trim() || !url) return errors.push(`${label}: empty or invalid URL`);
		const seen = new Set<string>();
		let hash = url.hash;
		while (local(url)) {
			const path = decode(url.pathname);
			const anchor = decode(hash.slice(1), decodeURIComponent);
			if (!path || anchor === undefined) return errors.push(`${label}: invalid URL escape`);
			if (seen.has(path)) return errors.push(`${label}: redirect loop at ${path}`);
			seen.add(path);
			const target = rules.get(path);
			if (target) {
				url = target;
				hash = target.hash || hash;
				continue;
			}
			if (externalPrefixes.some((p) => path.startsWith(p))) return;
			const file = paths.get(path);
			if (!file || (asset && file.endsWith(".html")))
				return errors.push(`${label}: missing ${asset ? "asset" : "target"} ${path}`);
			if (hash && file.endsWith(".html") && !ids.get(file)?.has(anchor))
				errors.push(`${label}: no anchor ${hash} in ${file}`);
			return;
		}
	}

	for (const [source, target] of rules) check({ from: `/_redirects#${source}`, value: target.href });
	for (const ref of refs) check(ref);
	return errors;
}
