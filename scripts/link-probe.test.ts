import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { readInputs, targetsFor } from "./check-external-links";

const ROOT = join(import.meta.dir, "..");

test("the link probe artifact finds the same links without a checkout", async () => {
	const root = await mkdtemp(join(tmpdir(), "link-probe-"));
	try {
		const dist = join(root, "built");
		for (const [path, text] of Object.entries({
			"llms.txt": "https://doc.moq.dev/llms",
			// Escaped, so the bundle fails without the entities package.
			"index.html": '<a href="https:&#47;&#47;doc.moq.dev/home?a=1&amp;b=2">docs</a>',
			"index.md": "https://doc.moq.dev/under\\_score",
			"demo/index.html": '<div data-demo-list><a href="/fleet">Fleet</a></div>',
			"huh/a b/index.html": "https://demo.moq.dev/nested",
			"blog/index.html": "https://bench.moq.dev/blog",
			"blog/old/index.html": "https://doc.moq.dev/frozen",
			"_astro/app.js": "https://doc.moq.dev/script",
		})) {
			await mkdir(dirname(join(dist, path)), { recursive: true });
			await writeFile(join(dist, path), text);
		}
		const out = join(root, "artifact");
		const just = Bun.spawnSync(["just", "link-probe", out, dist], { cwd: ROOT });
		expect(just.exitCode, just.stderr.toString()).toBe(0);
		expect(await readFile(join(out, "package.json"), "utf8")).toContain('"packageManager": "bun@');

		// Records each probe instead of sending it. Place it in a directory with a space
		// and `$` so unquoted or double-quoted shell interpolation fails on Linux/macOS too
		// (Bun's --preload resolver rewrites literal `\` to `/` even on POSIX).
		const log = join(root, "probed");
		const preloadDir = join(root, "preload $dir");
		await mkdir(preloadDir, { recursive: true });
		const preload = join(preloadDir, "fetch.js");
		await writeFile(
			preload,
			`import { appendFileSync } from "node:fs";
			globalThis.fetch = async (url) => {
				appendFileSync(${JSON.stringify(log)}, url + "\\n");
				if (url.pathname === process.env.BROKEN) return new Response(null, { status: 500 });
				if (url.pathname === "/demos.json") return new Response(process.env.DEMOS);
				return new Response(null);
			};`,
		);
		// The workflow's own command, run where no node_modules is in reach.
		const workflow = Bun.YAML.parse(await readFile(join(ROOT, ".github/workflows/deploy.yml"), "utf8")) as {
			jobs: Record<string, { steps: { run?: string }[] }>;
		};
		const command = workflow.jobs["external-links"].steps.at(-1)?.run;
		expect(command).toStartWith("bun --no-install ");
		if (!command) throw new Error("missing external-links workflow command");
		const fleet = { title: "Fleet", url: "https://demo.moq.dev/fleet" };
		const probe = ({ broken = "", demos = [fleet], mode = "live" } = {}) =>
			Bun.spawnSync(["sh", "-c", command.replace(/^bun\b/, 'bun --preload "$1"'), "_", preload], {
				cwd: out,
				env: { ...process.env, MODE: mode, BROKEN: broken, DEMOS: JSON.stringify(demos) },
			});
		const passed = probe();
		expect(passed.exitCode, passed.stderr.toString()).toBe(0);

		const expected = targetsFor("live", await readInputs(dist, join(ROOT, "public"))).map(({ url }) => url.toString());
		expected.push("https://demo.moq.dev/demos.json");
		expect(expected).toContain("https://doc.moq.dev/home?a=1&b=2");
		expect(expected).toContain("https://demo.moq.dev/nested");
		expect((await readFile(log, "utf8")).trim().split("\n").sort()).toEqual(expected.sort());

		const failed = probe({ broken: "/nested" });
		expect(failed.exitCode).toBe(1);
		expect(failed.stderr.toString()).toContain("demo link https://demo.moq.dev/nested failed via HEAD: HTTP 500");

		const boy = { title: "MoQ Boy", url: "https://demo.moq.dev/boy" };
		// The real _redirects retires /carla, which the feed may list until the release.
		const carla = { title: "CARLA", url: "https://moq.dev/carla/" };
		const staged = probe({ demos: [fleet, carla], mode: "staging" });
		expect(staged.exitCode, staged.stderr.toString()).toBe(0);
		for (const [options, error] of [
			[{ demos: [fleet, carla] }, "::error::CARLA (https://moq.dev/carla/) is missing from /demo"],
			[{ demos: [fleet, boy] }, "::error::MoQ Boy (https://demo.moq.dev/boy) is missing from /demo"],
			[{ demos: [boy] }, "::error::/demo links to https://moq.dev/fleet, retired from demo.moq.dev"],
			[{ broken: "/demos.json" }, "::error::cannot compare /demo with https://demo.moq.dev/demos.json: HTTP 500"],
		] satisfies [Parameters<typeof probe>[0], string][]) {
			const mismatch = probe(options);
			expect(mismatch.exitCode, error).toBe(1);
			expect(mismatch.stderr.toString()).toContain(error);
		}
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}, 30_000);
