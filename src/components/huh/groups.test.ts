import { describe, expect, test } from "bun:test";
import { BEHIND, FPS, GOP, type Policy, RATE, Sim } from "./groups";

const DT = 1 / 60;
const run = (sim: Sim, seconds: number, bandwidth: number) => {
	for (let t = 0; t < seconds; t += DT) sim.step(DT, bandwidth);
	return sim;
};

describe("Sim", () => {
	test("frames trickle out as they're encoded, never before", () => {
		for (const policy of ["newest", "oldest"] as Policy[]) {
			const sim = new Sim(policy);
			for (let i = 0; i < 180; i++) {
				sim.step(DT, RATE * 8);
				for (const f of sim.frames) {
					expect(f.ts).toBeLessThanOrEqual(sim.t);
					if (f.arrived !== undefined) expect(f.arrived).toBeGreaterThanOrEqual(f.ts);
				}
			}
			expect(sim.behind()).toBeLessThan(0.2);
		}
	});

	test("groups tile the timeline with no gaps", () => {
		const { frames } = run(new Sim("newest"), 5, RATE * 2);
		frames.slice(1).forEach((f, i) => {
			const prev = frames[i];
			expect(f.ts - prev.ts).toBeCloseTo(1 / FPS);
			expect(f.index).toBe((prev.index + 1) % GOP);
			expect(f.group).toBe(prev.group + (f.index === 0 ? 1 : 0));
		});
	});

	test("newest first stays within about a group of live, resetting only older groups' tails", () => {
		const sim = run(new Sim("newest"), 20, RATE * 0.7);
		expect(sim.behind()).toBeLessThan((GOP * 2) / FPS);
		const newest = sim.frames[sim.frames.length - 1].group;
		const reset = sim.frames.filter((f) => f.reset !== undefined);
		expect(reset.length).toBeGreaterThan(0);
		for (const f of reset) {
			expect(f.group).toBeLessThan(newest);
			expect(f.arrived).toBeUndefined();
		}
	});

	test("oldest first skips nothing and falls further behind", () => {
		const sim = run(new Sim("oldest"), 6, RATE * 0.8);
		const early = sim.behind();
		run(sim, 4, RATE * 0.8);
		expect(sim.behind()).toBeGreaterThan(early + 0.5);
		expect(sim.frames.some((f) => f.reset !== undefined)).toBe(false);
	});

	test("both policies send the same bytes, so only the order differs", () => {
		const sent = (policy: Policy) => run(new Sim(policy), 8, RATE * 0.8).frames.reduce((n, f) => n + f.sent, 0);
		expect(Math.abs(sent("newest") - sent("oldest"))).toBeLessThan(RATE * 0.1);
	});

	test("a backlog deeper than BEHIND is skipped rather than held forever", () => {
		const sim = new Sim("oldest");
		for (let t = 0; t < BEHIND * 4; t += DT) {
			sim.step(DT, RATE * 0.6);
			expect(sim.frames.length).toBeLessThan((BEHIND + 3) * FPS);
			if (sim.t > BEHIND) expect(sim.behind()).toBeLessThan(BEHIND + GOP / FPS + 0.6);
		}
	});
});
