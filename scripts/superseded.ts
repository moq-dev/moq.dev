#!/usr/bin/env bun

/**
 * Decides whether a queued deploy should leave the site to a newer push's run.
 *
 * GitHub starts no run for a push that only touches `paths-ignore` in deploy.yml, so such a push supersedes nothing:
 * yielding to it would leave the site undeployed. This reads that same list, and compares whole trees in Git because
 * the compare API truncates long file lists.
 */

import { appendFileSync } from "node:fs";
import { join } from "node:path";

/**
 * `early` runs before the build, when a fetch can still show the tip from before this push, so only a descendant
 * counts. `final` runs just before the upload and yields to any other deployable tree.
 */
export type Stage = "early" | "final";

/** Reads deploy.yml's `paths-ignore`, allowing only exact paths and `directory/**`. */
export function ignoredPaths(workflow: string): string[] {
	const patterns = (Bun.YAML.parse(workflow) as { on?: { push?: { "paths-ignore"?: unknown } } })?.on?.push?.[
		"paths-ignore"
	];
	if (!Array.isArray(patterns) || !patterns.length) throw new Error("deploy.yml has no on.push.paths-ignore list");
	for (const pattern of patterns) {
		// Anything else would need GitHub's own glob rules to match what it skips.
		if (typeof pattern !== "string" || /[*?+[\]!]/.test(pattern.replace(/\/\*\*$/, "")))
			throw new Error(`unsupported paths-ignore pattern ${pattern}: use an exact path or directory/**`);
	}
	return patterns;
}

/** Whether a change to this path can change the deployed site. */
export function deployable(path: string, ignored: string[]): boolean {
	return !ignored.some((pattern) =>
		pattern.endsWith("/**") ? path.startsWith(pattern.slice(0, -2)) : path === pattern,
	);
}

export function isSuperseded(
	stage: Stage,
	tip: {
		/** Whether the tip is this push or builds on it. */
		descends: boolean;
		/** Every path that differs between this push and the tip. */
		changed: string[];
	},
	ignored: string[],
): boolean {
	if (stage === "early" && !tip.descends) return false;
	return tip.changed.some((path) => deployable(path, ignored));
}

async function git(cwd: string, args: string[], allowed = [0]): Promise<{ code: number; stdout: string }> {
	const proc = Bun.spawn(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
	const [stdout, stderr, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	if (!allowed.includes(code)) throw new Error(`git ${args[0]} exited ${code}: ${stderr.trim()}`);
	return { code, stdout };
}

/** Compares the checked out push with its branch's tip on origin. */
export async function check(stage: Stage, branch: string, cwd: string): Promise<{ superseded: boolean; tip: string }> {
	const ignored = ignoredPaths(await Bun.file(join(cwd, ".github/workflows/deploy.yml")).text());
	// Actions checks out a single commit. Ancestry needs the history and the comparison needs the trees, but not the files.
	const depth = "--depth=2147483647";
	await git(cwd, [
		"fetch",
		"--no-tags",
		"--no-recurse-submodules",
		depth,
		"--filter=blob:none",
		"origin",
		`refs/heads/${branch}`,
	]);
	const tip = (await git(cwd, ["rev-parse", "FETCH_HEAD"])).stdout.trim();
	// Listing a rename as both of its paths catches a site file that moved into an ignored directory.
	const [ancestry, diff] = await Promise.all([
		git(cwd, ["merge-base", "--is-ancestor", "HEAD", tip], [0, 1]),
		git(cwd, ["diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z", "HEAD", tip]),
	]);
	const descends = ancestry.code === 0;
	const changed = diff.stdout.split("\0").filter(Boolean);
	return { superseded: isSuperseded(stage, { descends, changed }, ignored), tip };
}

if (import.meta.main) {
	try {
		const [stage, branch, ...rest] = process.argv.slice(2);
		if ((stage !== "early" && stage !== "final") || !branch || rest.length)
			throw new Error("usage: bun scripts/superseded.ts <early|final> <branch>");
		const { superseded, tip } = await check(stage, branch, process.cwd());
		if (superseded) console.log(`::notice::Skipping the deploy: ${branch} moved to ${tip}, whose run deploys it.`);
		if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `current=${!superseded}\n`);
	} catch (error) {
		console.error(error instanceof Error ? error.message : error);
		process.exitCode = 1;
	}
}
