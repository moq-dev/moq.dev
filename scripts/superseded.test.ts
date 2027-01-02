import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { check, deployable, ignoredPaths, isSuperseded, type Stage } from "./superseded";

const ROOT = join(import.meta.dir, "..");
const WORKFLOW = await readFile(join(ROOT, ".github/workflows/deploy.yml"), "utf8");
const IGNORED = ignoredPaths(WORKFLOW);

describe("ignored paths", () => {
	test("skip notes and maintainer tools, and nothing that reaches the site or Worker", () => {
		for (const path of [
			"quest/README.md",
			"quest/m0/a.md",
			"AGENTS.md",
			"VISION.md",
			"README.md",
			"worker/README.md",
			"tools/cards/render.ts",
			".claude/skills/.hidden/SKILL.md",
			".agents/skills",
			"flake.nix",
			"flake.lock",
			"quest.toml",
			"biome.json",
			"scripts/smoke.ts",
			"worker/check-dist.mjs",
			"worker/ci.env",
			".github/dependabot.yml",
			".github/workflows/queue.yml",
			".github/workflows/queue-build.yml",
			".github/workflows/alert.yml",
		])
			expect(deployable(path, IGNORED), path).toBe(false);
		for (const path of [
			"src/pages/index.astro",
			"src/pages/quest/a.md",
			"public/_redirects",
			"public/README.md",
			"worker/index.ts",
			"worker/package.json",
			"worker/bun.lock",
			"wrangler.jsonc",
			"astro.config.ts",
			"tsconfig.json",
			"bunfig.toml",
			"package.json",
			"bun.lock",
			"demos",
			".env.live",
			"scripts/check-external-links.ts",
			"scripts/check-links.ts",
			"scripts/check-og.ts",
			"scripts/check-pages.ts",
			"scripts/deploy-smoke.ts",
			"scripts/headers.ts",
			"scripts/markdown-worker.ts",
			"scripts/superseded.ts",
			"justfile",
			".github/workflows/deploy.yml",
			"questions/a.md",
			"toolsmith.ts",
		])
			expect(deployable(path, IGNORED), path).toBe(true);
	});

	test("reject a list this can't match the way GitHub does", () => {
		const workflow = (pattern: string) => `on:\n  push:\n    paths-ignore: ["${pattern}"]`;
		expect(ignoredPaths(workflow("quest/**"))).toEqual(["quest/**"]);
		for (const pattern of ["**/README.md", "quest/*", "!src/**", "docs/[a-z]/**", "a?.md", "**"])
			expect(() => ignoredPaths(workflow(pattern)), pattern).toThrow("unsupported");
		expect(() => ignoredPaths("on:\n  push:\n    branches: [main]")).toThrow("no on.push.paths-ignore");
	});

	test("are too few to hide a site change behind GitHub's diff limit", () => {
		const { stdout, exitCode } = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: ROOT });
		expect(exitCode).toBe(0);
		const files = stdout.toString().split("\0").filter(Boolean);
		// GitHub matches the filter against only a diff's first 300 files, and skips the run when they are all ignored.
		// A diff lists at most the ignored files of both its trees, so half the limit each leaves room for the site's.
		expect(files.filter((path) => !deployable(path, IGNORED)).length).toBeLessThan(150);
	});
});

/** An origin, and a clone to push from, cleaned up when `run` finishes. */
async function withRepository<T>(
	run: (repo: {
		author: string;
		git: (cwd: string, ...args: string[]) => Promise<string>;
		commit: (...paths: string[]) => Promise<string>;
		push: (...paths: string[]) => Promise<string>;
		checkout: (sha: string) => Promise<string>;
		superseded: (sha: string) => Promise<{ early: boolean; final: boolean }>;
		branch: string;
	}) => Promise<T>,
	branch = "main",
): Promise<T> {
	const root = await mkdtemp(join(tmpdir(), "superseded-"));
	try {
		const origin = join(root, "origin.git");
		const author = join(root, "author");
		const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
		const git = async (cwd: string, ...args: string[]) => {
			const identity = ["-c", "user.name=test", "-c", "user.email=test@example.com"];
			const proc = Bun.spawn(["git", ...identity, ...args], { cwd, env, stdout: "pipe", stderr: "pipe" });
			const [stdout, stderr, exitCode] = await Promise.all([
				new Response(proc.stdout).text(),
				new Response(proc.stderr).text(),
				proc.exited,
			]);
			if (exitCode) throw new Error(`git ${args.join(" ")}: ${stderr}`);
			return stdout.trim();
		};
		await git(root, "init", "-q", "--bare", "-b", branch, origin);
		// What GitHub allows, so the checkout can skip file contents.
		await git(origin, "config", "uploadpack.allowFilter", "true");
		await git(root, "clone", "-q", origin, author);
		await git(author, "checkout", "-q", "-B", branch);
		const write = async (path: string, text: string) => {
			await mkdir(dirname(join(author, path)), { recursive: true });
			await writeFile(join(author, path), text);
		};
		let serial = 0;
		const commit = async (...paths: string[]) => {
			await Promise.all(paths.map((path) => write(path, `${++serial}`)));
			await git(author, "add", "-A");
			await git(author, "commit", "-q", "--allow-empty", "-m", `push ${paths.join(" ")}`);
			return git(author, "rev-parse", "HEAD");
		};
		const push = async (...paths: string[]) => {
			const sha = await commit(...paths);
			await git(author, "push", "-q", "--force", "origin", branch);
			return sha;
		};
		await write(".github/workflows/deploy.yml", WORKFLOW);
		await push("src/index.ts", "quest/a.md");
		/** Checks a push out as actions/checkout does: one commit, detached. */
		const checkout = async (sha: string) => {
			const cwd = await mkdtemp(join(root, "run-"));
			await git(cwd, "init", "-q");
			await git(cwd, "remote", "add", "origin", `file://${origin}`);
			await git(cwd, "fetch", "-q", "--depth=1", "origin", sha);
			await git(cwd, "checkout", "-q", "FETCH_HEAD");
			return cwd;
		};
		const superseded = async (sha: string) => {
			const cwd = await checkout(sha);
			// Both stages run in one checkout.
			const early = await check("early", branch, cwd);
			const final = await check("final", branch, cwd);
			return { early: early.superseded, final: final.superseded };
		};
		return await run({ author, git, commit, push, checkout, superseded, branch });
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}

describe("supersede check against a Git origin", () => {
	const deploys = { early: false, final: false };
	const yields = { early: true, final: true };

	test.concurrent("yields only to pushes that start a run", async () => {
		await withRepository(async ({ push, superseded }) => {
			const first = await push("src/index.ts");
			expect(await superseded(first), "site-only").toEqual(deploys);
			const quest = await push("quest/a.md", "worker/README.md", ".claude/b.md");
			const [siteToQuest, questOnly] = await Promise.all([superseded(first), superseded(quest)]);
			expect(siteToQuest, "site -> quest").toEqual(deploys);
			expect(questOnly, "quest-only").toEqual(deploys);
			const second = await push("worker/index.ts", "quest/a.md");
			expect(await superseded(first), "site -> quest -> site").toEqual(yields);
			await push("tools/c.ts");
			const [siteQuestSiteQuest, lastSite] = await Promise.all([superseded(first), superseded(second)]);
			expect(siteQuestSiteQuest, "site -> quest -> site -> quest").toEqual(yields);
			expect(lastSite, "the last site push").toEqual(deploys);
		});
	}, 30_000);

	test.concurrent("compares a release merge by what it changes", async () => {
		await withRepository(async ({ author, git, commit, push, superseded, branch }) => {
			const merge = async (...paths: string[]) => {
				await git(author, "checkout", "-q", "-B", "main");
				for (const path of paths) await commit(path);
				await git(author, "checkout", "-q", branch);
				await git(author, "merge", "-q", "--no-ff", "-m", "release", "main");
				return push();
			};
			const first = await merge("src/a.ts", "quest/b.md");
			expect(await superseded(first)).toEqual(deploys);
			await merge("quest/c.md");
			expect(await superseded(first)).toEqual(deploys);
			await merge("quest/d.md", "src/e.ts");
			expect(await superseded(first)).toEqual(yields);
		}, "release");
	}, 30_000);

	test.concurrent("counts a site file that moved into an ignored directory", async () => {
		await withRepository(async ({ author, push, superseded }) => {
			const first = await push("src/draft.md");
			await rename(join(author, "src/draft.md"), join(author, "quest/draft.md"));
			await push();
			expect(await superseded(first)).toEqual(yields);
		});
	}, 30_000);

	test.concurrent("counts more files than GitHub's compare API lists", async () => {
		await withRepository(async ({ push, superseded }) => {
			const first = await push("src/index.ts");
			const quests = Array.from({ length: 400 }, (_, index) => `quest/${index}.md`);
			await push(...quests);
			expect(await superseded(first)).toEqual(deploys);
			await push("worker/index.ts");
			expect(await superseded(first)).toEqual(yields);
		});
	}, 30_000);

	test.concurrent("doesn't yield early to an older tip, which a fresh push can still show", async () => {
		await withRepository(async ({ author, git, push, superseded, branch }) => {
			const first = await push("src/index.ts");
			const second = await push("src/index.ts");
			await git(author, "push", "-q", "--force", "origin", `${first}:${branch}`);
			expect(await superseded(second)).toEqual({ early: false, final: true });
		});
	}, 30_000);

	test.concurrent("writes the step output, and fails when it can't compare", async () => {
		await withRepository(async ({ push, checkout }) => {
			const first = await push("src/index.ts");
			const cwd = await checkout(first);
			const output = join(cwd, "output");
			const run = async (...args: string[]) => {
				const script = join(import.meta.dir, "superseded.ts");
				const env = { ...process.env, GITHUB_OUTPUT: output };
				const proc = Bun.spawn([process.execPath, script, ...args], {
					cwd,
					env,
					stdout: "ignore",
					stderr: "ignore",
				});
				return proc.exited;
			};
			expect(await run("early", "main")).toBe(0);
			expect(await readFile(output, "utf8")).toBe("current=true\n");
			await push("src/index.ts");
			expect(await run("final", "main")).toBe(0);
			expect(await readFile(output, "utf8")).toBe("current=true\ncurrent=false\n");
			for (const args of [["final", "gone"], ["late", "main"], ["final"]])
				expect(await run(...args), args.join(" ")).toBe(1);
			expect(await readFile(output, "utf8")).toBe("current=true\ncurrent=false\n");
		});
	}, 30_000);
});

/**
 * Plays random pushes against runs that GitHub starts and the deploy queue serializes in any order. Returns whether the
 * site ends up matching the tip.
 */
function simulate(seed: number, decide: typeof isSuperseded): boolean {
	let state = seed;
	const random = () => {
		state = (Math.imul(state, 1103515245) + 12345) >>> 0;
		return state / 2 ** 32;
	};
	const pick = (count: number) => Math.floor(random() * count);
	type Tree = Record<string, number>;
	const paths = ["src/a.ts", "worker/b.ts", "quest/c.md", "tools/d.ts", "README.md"];
	const diff = (a: Tree, b: Tree) => paths.filter((path) => a[path] !== b[path]);
	const site = (tree: Tree) => [tree["src/a.ts"], tree["worker/b.ts"]].join();

	const pushes: Tree[] = [Object.fromEntries(paths.map((path) => [path, 0]))];
	let deployed = pushes[0];
	const queue: number[] = [];
	let running: { push: number; stage: Stage | "upload" } | undefined;
	let remaining = 1 + pick(6);
	while (remaining || queue.length || running) {
		if (remaining && random() < 0.4) {
			remaining--;
			const tree = { ...pushes[pushes.length - 1] };
			// Few values, so pushes also revert each other.
			for (let i = 1 + pick(2); i > 0; i--) tree[paths[pick(paths.length)]] = pick(3);
			const before = pushes[pushes.length - 1];
			pushes.push(tree);
			// Written out rather than shared with the code under test.
			if (diff(before, tree).some((path) => path === "src/a.ts" || path === "worker/b.ts"))
				queue.push(pushes.length - 1);
			continue;
		}
		if (!running) {
			if (queue.length) running = { push: queue.splice(pick(queue.length), 1)[0], stage: "early" };
			continue;
		}
		const tree = pushes[running.push];
		if (running.stage === "upload") {
			deployed = tree;
			running = undefined;
			continue;
		}
		// The early check can still see the tip from before its own push.
		const tip = running.stage === "early" && random() < 0.3 ? running.push - 1 : pushes.length - 1;
		const seen = { descends: tip >= running.push, changed: diff(tree, pushes[tip]) };
		if (decide(running.stage, seen, IGNORED)) running = undefined;
		else running.stage = running.stage === "early" ? "final" : "upload";
	}
	return site(deployed) === site(pushes[pushes.length - 1]);
}

describe("supersede order", () => {
	const seeds = Array.from({ length: 20_000 }, (_, seed) => seed);

	test("always ends with the tip's site deployed", () => {
		expect(seeds.filter((seed) => !simulate(seed, isSuperseded))).toEqual([]);
	});

	test("would fail if any newer push superseded, if none did, or if a stale tip did", () => {
		const faults: Record<string, typeof isSuperseded> = {
			any: (stage, tip) => (stage === "final" || tip.descends) && tip.changed.length > 0,
			none: () => false,
			stale: (_stage, tip, ignored) => isSuperseded("final", tip, ignored),
		};
		for (const [name, fault] of Object.entries(faults))
			expect(
				seeds.some((seed) => !simulate(seed, fault)),
				name,
			).toBe(true);
	});
});
