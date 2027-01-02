import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import * as nodePath from "node:path";
import { relative, resolve, win32 } from "node:path";

const ROOT = resolve(import.meta.dir, "../..");

const RASTER_EXT = /\.(?:png|jpe?g|webp|gif|bmp|avif)$/i;
const MOQ_IMPORT = /(?:from\s+|(?:import|require)\s*\(\s*|import\s+)["']@moq\//;
const LOCAL_SPEC = /^(?:file:|link:|portal:|workspace:|github:|git\+|https?:|\.\.?\/|\/)/;

// Pure helpers exported for negative-injection unit tests below.
export function findDisallowedSubmodules(gitmodules: string): string[] {
	const paths: string[] = [];
	for (const match of gitmodules.matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)) {
		const path = match[1].trim();
		if (path !== "demos") paths.push(path);
	}
	return paths;
}

export function findLocalMoqDeps(pkg: {
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	overrides?: Record<string, string>;
	resolutions?: Record<string, string>;
}): string[] {
	const offenders: string[] = [];
	for (const section of [
		"dependencies",
		"devDependencies",
		"optionalDependencies",
		"peerDependencies",
		"overrides",
		"resolutions",
	] as const) {
		const entries = pkg[section];
		if (!entries) continue;
		for (const [name, spec] of Object.entries(entries)) {
			if (!name.startsWith("@moq/")) continue;
			// Only the demos workspace packages may use `workspace:*` until the demos submodule is dropped.
			if (name.startsWith("@moq/demo-") && spec === "workspace:*") continue;
			if (LOCAL_SPEC.test(spec)) {
				offenders.push(`${section}.${name}=${spec}`);
			}
		}
	}
	return offenders;
}

export function hasMoqImport(source: string): boolean {
	return MOQ_IMPORT.test(source);
}

export function isRasterAsset(path: string): boolean {
	return RASTER_EXT.test(path);
}

// Why a source file's animation would ignore the site's motion toggle, if it would.
export function findMotionBypass(path: string, source: string): string | undefined {
	const normalized = path.replaceAll("\\", "/");
	if (normalized === "src/lib/motion.ts" || normalized.endsWith(".test.ts")) return;
	// An .astro file's styles pass by using the `still` variant, which also follows the toggle.
	if (source.includes("prefers-reduced-motion")) return `${normalized}: reads prefers-reduced-motion`;
	if (/\baddEventListener\(\s*["']motion["']/.test(source))
		return `${normalized}: listens for "motion" without onMotion()`;
	if (
		normalized.startsWith("src/components/") &&
		/\brequestAnimationFrame\b/.test(source) &&
		!/from\s+["']@\/lib\/motion["']/.test(source)
	)
		return `${normalized}: calls requestAnimationFrame without @/lib/motion`;
}

// Ways a stylesheet would make Tailwind scan files outside src/, which can change the CSS without a deploy.
export function findUnscopedTailwind(
	path: string,
	source: string,
	pathApi: Pick<typeof nodePath, "dirname" | "isAbsolute" | "relative" | "resolve" | "sep"> = nodePath,
	root = ROOT,
): string[] {
	const normalized = path.replaceAll("\\", "/");
	const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
	const src = pathApi.resolve(root, "src");
	const outside = (spec: string) => {
		const target = pathApi.resolve(root, pathApi.dirname(normalized), spec);
		const rel = pathApi.relative(src, target);
		return rel === ".." || rel.startsWith(`..${pathApi.sep}`) || pathApi.isAbsolute(rel);
	};

	const offenders: string[] = [];
	for (const [rule, options] of css.matchAll(/@import\s+(?:url\(\s*)?["']?tailwindcss\b([^;]*)(?:;|$)/g)) {
		const base = options.match(/\bsource\(\s*(["'])(.*?)\1\s*\)/)?.[2];
		if (base === undefined || outside(base)) offenders.push(`${normalized}: ${rule}`);
	}
	// `@source not` and `@source inline()` scan no files.
	for (const [rule, , spec] of css.matchAll(/@source\s+(["'])(.*?)\1/g)) {
		if (outside(spec)) offenders.push(`${normalized}: ${rule}`);
	}
	return offenders;
}

test("thin shell: .gitmodules never re-adds a moq submodule", async () => {
	const gitmodulesPath = resolve(ROOT, ".gitmodules");
	if (!existsSync(gitmodulesPath)) return;
	const text = await Bun.file(gitmodulesPath).text();
	const disallowed = findDisallowedSubmodules(text);
	expect(
		disallowed,
		"Only the temporary demos submodule is allowed; consume @moq/* packages from npm (AGENTS.md).",
	).toEqual([]);
});

test("thin shell: published @moq/* packages never use local path overrides", async () => {
	const pkg = await Bun.file(resolve(ROOT, "package.json")).json();
	const offenders = findLocalMoqDeps(pkg);
	expect(
		offenders,
		"Fix @moq/* upstream in moq-dev/moq and consume published npm releases instead of local path overrides.",
	).toEqual([]);
});

test("plain DOM mounts: no SolidJS (.tsx) file imports @moq/*", async () => {
	const offenders: string[] = [];
	const glob = new Bun.Glob("src/**/*.tsx");
	for await (const file of glob.scan({ cwd: ROOT })) {
		const text = await Bun.file(resolve(ROOT, file)).text();
		if (hasMoqImport(text)) offenders.push(file.replaceAll("\\", "/"));
	}
	expect(
		offenders,
		"Mount @moq/* players and demos as plain DOM custom elements in .astro/.ts instead of SolidJS wrapper islands.",
	).toEqual([]);
});

test("hand-drawn art: public/drawn and public/icons contain only traced SVGs", async () => {
	const offenders: string[] = [];
	for (const dir of ["public/drawn", "public/icons"]) {
		const glob = new Bun.Glob(`${dir}/**/*`);
		for await (const file of glob.scan({ cwd: ROOT })) {
			if (isRasterAsset(file)) offenders.push(relative(ROOT, resolve(ROOT, file)).replaceAll("\\", "/"));
		}
	}
	expect(
		offenders,
		"Hand-drawn art and icons ship as SVG: run `just trace <file>`, compare visually, and delete the raster file (tools/drawn/README.md).",
	).toEqual([]);
});

test("motion toggle: every animation goes through src/lib/motion.ts", async () => {
	const offenders: string[] = [];
	const glob = new Bun.Glob("src/**/*.{ts,tsx,astro}");
	for await (const file of glob.scan({ cwd: ROOT })) {
		const normalized = file.replaceAll("\\", "/");
		const offender = findMotionBypass(normalized, await Bun.file(resolve(ROOT, file)).text());
		if (offender) offenders.push(offender);
	}
	expect(
		offenders,
		"Animate with createPlayer() or whileLive(), and read motion with isStill() and onMotion(), from @/lib/motion.",
	).toEqual([]);
});

test("Tailwind scans only src/", async () => {
	const entry = await Bun.file(resolve(ROOT, "src/layouts/global.css")).text();
	expect(entry).toContain('@import "tailwindcss" source(');

	const offenders: string[] = [];
	const glob = new Bun.Glob("src/**/*.{css,astro}");
	for await (const file of glob.scan({ cwd: ROOT })) {
		const normalized = file.replaceAll("\\", "/");
		offenders.push(...findUnscopedTailwind(normalized, await Bun.file(resolve(ROOT, file)).text()));
	}
	expect(
		offenders,
		'Import Tailwind with source("../") so quest/, docs, and tools/ edits never change the built CSS (#513).',
	).toEqual([]);
});

test("invariant detectors reject injected violations", () => {
	expect(findDisallowedSubmodules('[submodule "moq"]\n\tpath = moq\n[submodule "demos"]\n\tpath = demos\n')).toEqual([
		"moq",
	]);
	expect(
		findLocalMoqDeps({
			dependencies: {
				"@moq/watch": "file:../moq/js/watch",
				"@moq/publish": "workspace:*",
				"@moq/demo-boy": "workspace:*",
				"@moq/demo-fleet": "file:./demos/fleet/web",
			},
		}),
	).toEqual([
		"dependencies.@moq/watch=file:../moq/js/watch",
		"dependencies.@moq/publish=workspace:*",
		"dependencies.@moq/demo-fleet=file:./demos/fleet/web",
	]);
	expect(hasMoqImport('import "@moq/demo-boy";')).toBe(true);
	expect(hasMoqImport('import { Watch } from "@moq/watch";')).toBe(true);
	expect(hasMoqImport('const mod = require("@moq/publish");')).toBe(true);
	expect(hasMoqImport('import { createSignal } from "solid-js";')).toBe(false);
	expect(isRasterAsset("public/drawn/cat.png")).toBe(true);
	expect(isRasterAsset("public/icons/use-case/voice.svg")).toBe(false);

	const reads = 'matchMedia("(prefers-reduced-motion: reduce)")';
	const loops = "requestAnimationFrame(tick)";
	const imports = 'import { whileLive } from "@/lib/motion";\n';
	expect(findMotionBypass("src/components/a.tsx", reads)).toContain("prefers-reduced-motion");
	expect(findMotionBypass("src/components/a.tsx", imports + reads)).toContain("prefers-reduced-motion");
	expect(findMotionBypass("src/layouts/a.astro", `<script>\n${imports}${reads};\n</script>`)).toContain(
		"prefers-reduced-motion",
	);
	expect(
		findMotionBypass("src/layouts/a.astro", "<style>.a { @variant still { opacity: 1; } }</style>"),
	).toBeUndefined();
	expect(
		findMotionBypass("src/layouts/a.astro", `<script>\n${imports}document.addEventListener("motion", run);\n</script>`),
	).toContain("onMotion");
	expect(findMotionBypass("src/lib/motion.ts", reads)).toBeUndefined();
	expect(findMotionBypass("src/components/a.tsx", loops)).toContain("requestAnimationFrame");
	expect(findMotionBypass("src/components/a.astro", loops)).toContain("requestAnimationFrame");
	expect(findMotionBypass("src/components/a.tsx", imports + loops)).toBeUndefined();
	expect(findMotionBypass("src\\lib\\motion.ts", reads)).toBeUndefined();
	expect(findMotionBypass("src\\components\\a.tsx", loops)).toContain("requestAnimationFrame");
	expect(findMotionBypass("src\\components\\a.tsx", imports + loops)).toBeUndefined();

	const tailwind = (css: string) => findUnscopedTailwind("src/layouts/a.css", css);
	expect(tailwind('@import "tailwindcss" source("../");')).toEqual([]);
	expect(tailwind('@import "tailwindcss" source("../"); @source "../pages"; @source not "../../quest";')).toEqual([]);
	for (const css of [
		'@import "tailwindcss";',
		"@import 'tailwindcss'",
		'@import url("tailwindcss");',
		'@import "tailwindcss/utilities" layer(utilities);',
		'@import "tailwindcss" /* source("../") */;',
		'@import "tailwindcss" source(none);',
		'@import "tailwindcss" source("../../");',
		'@import "tailwindcss" source("../../src-old");',
		'@import "tailwindcss" source("../"); @source "../../quest";',
	]) {
		expect(tailwind(css), css).toHaveLength(1);
	}
	expect(findUnscopedTailwind("src\\layouts\\a.css", '@import "tailwindcss" source("../");')).toEqual([]);
	expect(findUnscopedTailwind("src\\layouts\\a.css", '@import "tailwindcss" source("../../");')).toHaveLength(1);
	const winTailwind = (css: string) => findUnscopedTailwind("src\\layouts\\a.css", css, win32, "C:\\repo");
	expect(winTailwind('@import "tailwindcss" source("../");')).toEqual([]);
	expect(winTailwind('@import "tailwindcss" source("../pages");')).toEqual([]);
	expect(winTailwind('@import "tailwindcss" source("../../");')).toHaveLength(1);
	expect(winTailwind('@import "tailwindcss" source("../../src-old");')).toHaveLength(1);
	expect(winTailwind('@import "tailwindcss" source("D:\\\\other");')).toHaveLength(1);
});
