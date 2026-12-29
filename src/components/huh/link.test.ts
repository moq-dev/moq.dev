import { describe, expect, test } from "bun:test";
import { TRACKS } from "./feeds";
import { advance, congest, HISTORY, type Link, move, open, PEAK, STEP, sample, schedule } from "./link";

const LIVE = TRACKS.reduce((sum, t) => sum + t.kbps, 0);

const run = (link: Link, ms: number) => {
	for (let t = 0; t < ms; t += STEP) advance(link);
};
const flow = (link: Link, name: string) => {
	const found = link.flows.find((f) => f.track.name === name);
	if (!found) throw new Error(`no ${name}`);
	return found;
};
const starved = (link: Link) => link.flows.filter((f) => f.gaps.length).map((f) => f.track.name);

describe("link", () => {
	test("carries every track live with nothing in the way", () => {
		const link = open(TRACKS);
		run(link, HISTORY);
		expect(starved(link)).toEqual([]);
		expect(schedule(link).total).toBe(LIVE);
	});

	test("one cut starves only the lowest priority, and stacking climbs the ranks", () => {
		const link = open(TRACKS);
		congest(link);
		expect(schedule(link).rates).toEqual([60, 40, 1100, 800, 1000]);
		run(link, 500);
		expect(starved(link)).toEqual(["camera"]);
		congest(link);
		expect(schedule(link).rates).toEqual([60, 40, 1100, 300, 0]);
		congest(link);
		expect(schedule(link).rates).toEqual([60, 40, 650, 0, 0]);
		run(link, 1000);
		expect(starved(link)).toEqual(["lidar", "thermal", "camera"]);
	});

	test("reranking moves the starvation to whatever is now last", () => {
		const link = open(TRACKS);
		for (let i = 4; i > 0; i--) move(link, i, -1);
		expect(link.flows.map((f) => f.track.name)).toEqual(["camera", "telemetry", "scout", "lidar", "thermal"]);
		congest(link);
		expect(schedule(link).rates).toEqual([3000, 0, 0, 0, 0]);
		move(link, 0, -1);
		move(link, 4, 1);
		expect(link.flows.map((f) => f.track.name)).toEqual(["camera", "telemetry", "scout", "lidar", "thermal"]);
	});

	test("recovers on its own: bursts, tapers, then runs live with every gap refilled", () => {
		const link = open(TRACKS);
		congest(link);
		run(link, 4000);
		expect(schedule(link).total).toBe(3000);
		run(link, 2500);
		expect(schedule(link).total).toBe(PEAK);
		run(link, 2500);
		expect(starved(link)).toEqual([]);
		expect(link.cuts).toEqual([]);
		expect(schedule(link).total).toBe(LIVE);
	});

	test("never sends more than the link carries, whatever the order and cuts", () => {
		let seed = 3;
		const random = () => {
			seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
			return seed / 2 ** 32;
		};
		const link = open(TRACKS);
		for (let i = 0; i < 4000; i++) {
			if (random() < 0.004) congest(link);
			if (random() < 0.02) move(link, Math.floor(random() * 5), random() < 0.5 ? -1 : 1);
			const { rates, total } = schedule(link);
			expect(total).toBeLessThanOrEqual(PEAK + 1e-6);
			// Strict priority: nothing below a track that is short of its live rate gets anything.
			const short = rates.findIndex((r, i) => r < link.flows[i].track.kbps - 1e-6);
			if (short >= 0) for (const r of rates.slice(short + 1)) expect(r).toBeCloseTo(0);
			advance(link);
			for (const f of link.flows) {
				f.gaps.forEach((g, i) => {
					expect(g.to).toBeGreaterThan(g.from);
					expect(g.to).toBeLessThanOrEqual(link.now);
					expect(g.from).toBeGreaterThanOrEqual(link.now - HISTORY);
					if (i) expect(g.from).toBeGreaterThanOrEqual(f.gaps[i - 1].to);
				});
			}
		}
	});
});

describe("sample", () => {
	test("holds the last picture through a gap", () => {
		const link = open(TRACKS);
		const camera = flow(link, "camera");
		const start = link.now;
		run(link, 1000);
		camera.gaps = [{ from: start + 200, to: start + 600 }];
		expect(sample(camera, link.now, start + 100)).toBe(start + 100);
		expect(sample(camera, link.now, start + 500)).toBe(start + 200);
		expect(sample(camera, link.now, start + 700)).toBe(start + 700);
	});

	test("shows nothing once everything has aged out", () => {
		const link = open(TRACKS);
		const camera = flow(link, "camera");
		camera.gaps = [{ from: link.now - HISTORY, to: link.now }];
		expect(sample(camera, link.now, link.now)).toBeUndefined();
	});
});
