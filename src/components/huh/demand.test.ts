import { describe, expect, test } from "bun:test";
import { RootSchema } from "@moq/hang/catalog";
import { CATALOG, copies, downlink, opaque, pull, uplink } from "./demand";
import { rate, TRACKS } from "./feeds";

const VIEWERS = ["pilot", "agent"];

describe("hops", () => {
	test("nobody pulling costs nothing anywhere", () => {
		expect(uplink(new Set(), VIEWERS, TRACKS)).toBe(0);
		expect(downlink(new Set(), VIEWERS, TRACKS)).toBe(0);
	});

	test("a track crosses the uplink once and the downlink once per viewer", () => {
		const pulls = new Set([pull("pilot", "camera"), pull("agent", "camera"), pull("agent", "scout")]);
		expect(copies(pulls, VIEWERS, "camera")).toBe(2);
		expect(uplink(pulls, VIEWERS, TRACKS)).toBe(4000 + 40);
		expect(downlink(pulls, VIEWERS, TRACKS)).toBe(8000 + 40);
	});

	test("the readout moves with every track, however small next to the rest", () => {
		for (let mask = 0; mask < 1 << TRACKS.length; mask++) {
			const base = TRACKS.reduce((sum, t, i) => sum + (mask & (1 << i) ? t.kbps : 0), 0);
			for (const [i, t] of TRACKS.entries()) if (!(mask & (1 << i))) expect(rate(base + t.kbps)).not.toBe(rate(base));
		}
	});
});

test("the catalog is one the real hang reader accepts, listing every track", () => {
	const root = RootSchema.parse(structuredClone(CATALOG));
	const listed = [root.video?.renditions, root.binary?.tracks, root.json?.tracks].flatMap((s) => Object.keys(s ?? {}));
	expect(listed.sort()).toEqual(TRACKS.map((t) => t.name).sort());
});

test("opaque names are stable, distinct, and hide the original", () => {
	const names = TRACKS.map((t) => opaque(t.name));
	expect(new Set(names).size).toBe(TRACKS.length);
	expect(TRACKS.map((t) => opaque(t.name))).toEqual(names);
	for (const [i, t] of TRACKS.entries()) expect(names[i]).not.toContain(t.name);
});
