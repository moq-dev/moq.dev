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

		// Records each probe instead of sending it.
		const log = join(root, "probed");
		await writeFile(
			join(root, "fetch.js"),
			`import { appendFileSync } from "node:fs";
			globalThis.fetch = async (url) => {
				appendFileSync(${JSON.stringify(log)}, url + "\\n");
				return new Response(null, { status: url.pathname === process.env.BROKEN ? 500 : 200 });
			};`,
		);
		// The workflow's own command, run where no node_modules is in reach.
		const workflow = Bun.YAML.parse(await readFile(join(ROOT, ".github/workflows/deploy.yml"), "utf8")) as {
			jobs: Record<string, { steps: { run?: string }[] }>;
		};
		const command = workflow.jobs["external-links"].steps.at(-1)?.run;
		expect(command).toStartWith("bun --no-install ");
		const probe = (broken = "") =>
			Bun.spawnSync(["sh", "-c", command?.replace("bun ", `bun --preload ${join(root, "fetch.js")} `) ?? ""], {
				cwd: out,
				env: { ...process.env, MODE: "live", BROKEN: broken },
			});
		const passed = probe();
		expect(passed.exitCode, passed.stderr.toString()).toBe(0);

		const expected = targetsFor("live", await readInputs(dist, join(ROOT, "public"))).map(({ url }) => url.toString());
		expect(expected).toContain("https://doc.moq.dev/home?a=1&b=2");
		expect(expected).toContain("https://demo.moq.dev/nested");
		expect((await readFile(log, "utf8")).trim().split("\n").sort()).toEqual(expected.sort());

		const failed = probe("/nested");
		expect(failed.exitCode).toBe(1);
		expect(failed.stderr.toString()).toContain("demo link https://demo.moq.dev/nested failed via HEAD: HTTP 500");
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}, 30_000);
