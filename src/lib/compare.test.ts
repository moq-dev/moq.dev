import { describe, expect, test } from "bun:test";
import { allFeatures, countByFilter, FILTERS, featureFilters, formatInline, matchesFilter, SECTIONS } from "./compare";

describe("compare data invariants", () => {
	test("section and feature ids are unique and non-empty", () => {
		const sectionIds = SECTIONS.map((s) => s.id);
		expect(new Set(sectionIds).size).toBe(sectionIds.length);
		for (const id of sectionIds) expect(id).toMatch(/^[a-z0-9-]+$/);

		const features = allFeatures();
		const featureIds = features.map((f) => f.id);
		expect(new Set(featureIds).size).toBe(featureIds.length);
		for (const f of features) {
			expect(f.id).toMatch(/^[a-z0-9-]+$/);
			expect(f.name.trim().length).toBeGreaterThan(0);
			expect(f.summary.trim().length).toBeGreaterThan(0);
		}
	});

	test("no row has unmatched backticks in summaries or notes", () => {
		const countTicks = (s?: string) => (s ? (s.match(/`/g) ?? []).length : 0);
		for (const f of allFeatures()) {
			expect(countTicks(f.name) % 2).toBe(0);
			expect(countTicks(f.summary) % 2).toBe(0);
			expect(countTicks(f.lite.note) % 2).toBe(0);
			expect(countTicks(f.kixel.note) % 2).toBe(0);
			expect(countTicks(f.ietf.note) % 2).toBe(0);
		}
	});

	test("every filter bucket is non-empty and kixel-only is a subset of moq-only", () => {
		const counts = countByFilter();
		for (const filter of FILTERS) {
			expect(counts[filter.id]).toBeGreaterThan(0);
		}
		expect(counts.all).toBe(allFeatures().length);
		expect(counts["kixel-only"]).toBeLessThanOrEqual(counts["moq-only"]);

		for (const feature of allFeatures()) {
			const scopes = featureFilters(feature);
			if (scopes.includes("kixel-only")) expect(scopes).toContain("moq-only");
			expect(scopes.includes("moq-only") && scopes.includes("ietf-only")).toBe(false);
		}
	});

	test("known flagship features land in the expected buckets", () => {
		const byId = new Map(allFeatures().map((f) => [f.id, f]));
		const get = (id: string) => {
			const feature = byId.get(id);
			if (!feature) throw new Error(`missing feature ${id}`);
			return feature;
		};
		expect(featureFilters(get("tunnels"))).toEqual(["all", "moq-only", "kixel-only"]);
		expect(featureFilters(get("subgroups"))).toEqual(["all", "ietf-only"]);
		expect(featureFilters(get("timestamps"))).toEqual(["all", "moq-only"]);
		expect(featureFilters(get("path-vector"))).toEqual(["all", "moq-only", "lite-split"]);
		expect(featureFilters(get("pull-pubsub"))).toEqual(["all"]);
	});
});

describe("matchesFilter and formatInline", () => {
	test("multi-word search matches across feature title, summary, code terms, and section title", () => {
		const tunnels = SECTIONS[0].features.find((f) => f.id === "tunnels");
		if (!tunnels) throw new Error("missing tunnels feature");
		expect(matchesFilter(tunnels, "all", "DIAL 0x10")).toBe(true);
		expect(matchesFilter(tunnels, "kixel-only", "backpressure")).toBe(true);
		expect(matchesFilter(tunnels, "ietf-only", "DIAL")).toBe(false);
		expect(matchesFilter(tunnels, "all", "services tunnel", SECTIONS[0].title)).toBe(true);
		expect(matchesFilter(tunnels, "all", "nonexistent-token")).toBe(false);
	});

	test("formatInline splits inline backtick code spans cleanly", () => {
		expect(formatInline("Uses `SETUP` and `0x1` streams.")).toEqual([
			{ text: "Uses ", code: false },
			{ text: "SETUP", code: true },
			{ text: " and ", code: false },
			{ text: "0x1", code: true },
			{ text: " streams.", code: false },
		]);
		expect(formatInline("plain text")).toEqual([{ text: "plain text", code: false }]);
	});
});
