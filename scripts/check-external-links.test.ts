import { describe, expect, test } from "bun:test";
import { extractDocUrls, probeTargets, targetsFor } from "./check-external-links";

describe("external link targets", () => {
	test("deduplicates documentation URLs and expands redirect splats", () => {
		const urls = extractDocUrls([
			"https://doc.moq.dev/lib.md",
			"https://doc.moq.dev/.well-known/agent-skills/:splat",
			"https://doc.moq.dev/lib.md",
		]);
		expect(urls.map((url) => url.toString())).toEqual([
			"https://doc.moq.dev/.well-known/agent-skills/index.json",
			"https://doc.moq.dev/lib.md",
		]);
	});

	test("uses the staging embed origins", () => {
		expect(targetsFor("staging", []).map(({ url }) => url.toString())).toEqual([
			"https://new.moq.pub/",
			"https://new.moq.watch/",
		]);
	});
});

test("probes with bounded concurrency and falls back from HEAD to GET", async () => {
	const targets = Array.from({ length: 5 }, (_, index) => ({
		url: new URL(`https://doc.moq.dev/${index}`),
		kind: "doc" as const,
	}));
	let active = 0;
	let maximum = 0;
	const methods: string[] = [];
	const results = await probeTargets(targets, {
		concurrency: 2,
		timeoutMs: 1000,
		fetcher: async (_url, init) => {
			active++;
			maximum = Math.max(maximum, active);
			methods.push(init?.method ?? "GET");
			await Promise.resolve();
			active--;
			return new Response("", { status: init?.method === "HEAD" ? 405 : 200 });
		},
	});

	expect(maximum).toBeLessThanOrEqual(2);
	expect(methods.filter((method) => method === "HEAD")).toHaveLength(5);
	expect(methods.filter((method) => method === "GET")).toHaveLength(5);
	expect(results.every(({ status }) => status === 200)).toBe(true);
});
