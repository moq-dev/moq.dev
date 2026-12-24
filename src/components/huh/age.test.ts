import { describe, expect, test } from "bun:test";
import { CONGESTION, expiry, type Fate, GROUP, overdue, type Present, Sim, type Viewer } from "./age";

const at = (sequence: number, arrived: number, newest = sequence + 0.9): Present => ({
	sequence,
	arrived,
	first: sequence,
	newest,
});

describe("expiry", () => {
	test("the latest group never expires, even at a budget of zero", () => {
		expect(expiry([at(3, 3)], 3, 100, 0)).toBeUndefined();
	});

	test("a budget of zero expires any superseded group", () => {
		expect(expiry([at(3, 3), at(4, 4, 4)], 3, 4, 0)).toBe("timestamp");
	});

	test("no limit never expires anything", () => {
		expect(expiry([at(3, 3), at(4, 4), at(99, 99)], 3, 1000, Number.POSITIVE_INFINITY)).toBeUndefined();
	});

	test("an age equal to the budget expires", () => {
		// Group 3 reaches up to 4; the newest frame at 6 puts it exactly 2 behind.
		expect(expiry([at(3, 3), at(4, 4), at(5, 5, 6)], 3, 5.5, 2)).toBe("timestamp");
		expect(expiry([at(3, 3), at(4, 4), at(5, 5, 5.99)], 3, 5.5, 2)).toBeUndefined();
	});

	test("a burst still reads as its true age, so catching up doesn't reset the clock", () => {
		// Groups 3 and 4 arrive together long after they were made: just arrived, but 6 s of media old.
		expect(expiry([at(3, 10), at(4, 10), at(9, 9.5, 10)], 3, 10, 4)).toBe("timestamp");
	});

	test("arrival age bounds what stalled timestamps can't", () => {
		// The successor arrived 5 s ago but the newest timestamp has barely moved past where it starts.
		expect(expiry([at(3, 3), at(4, 4, 4.1)], 3, 9, 4)).toBe("arrival");
	});

	test("the successor is the next group that actually arrived", () => {
		// Group 4 never arrived, so group 5 bounds group 3.
		expect(expiry([at(3, 3), at(5, 5, 7)], 3, 7, 2)).toBe("timestamp");
		expect(expiry([at(3, 3), at(5, 5, 6.5)], 3, 6, 2)).toBeUndefined();
	});
});

const VIEWERS: Viewer[] = [
	{ name: "operator", maxAge: 0.5 },
	{ name: "couch", maxAge: 4 },
	{ name: "archive", maxAge: 30 },
];

const run = (sim: Sim, seconds: number, dt = 1 / 30) => {
	for (let t = 0; t < seconds; t += dt) sim.step(dt);
};

// A full outage scenario: settle, congest, recover, settle.
function scenario(viewers: Viewer[], retention: number) {
	const sim = new Sim(
		viewers.map((v) => ({ ...v })),
		retention,
	);
	run(sim, 5);
	sim.congest();
	run(sim, CONGESTION + 15);
	return sim;
}

const count = (sim: Sim, viewer: number, test: (f: Fate) => boolean) =>
	sim.groups.filter((g) => test(g.fates[viewer])).length;

describe("Sim", () => {
	test("without congestion every viewer gets every group on time, even at a budget of zero", () => {
		for (const viewers of [VIEWERS, VIEWERS.map((v) => ({ ...v, maxAge: 0 }))]) {
			const sim = new Sim(viewers, 5);
			run(sim, 10);
			for (const g of sim.groups.slice(0, -1)) {
				expect(g.uplink.state).not.toBe("expired");
				for (const f of g.fates) expect(f).toMatchObject({ state: "done", late: false });
			}
		}
	});

	test("a viewer with no limit skips nothing, and loses only what the publisher evicts", () => {
		const recorder = [{ name: "recorder", maxAge: Number.POSITIVE_INFINITY }];
		const states = (retention: number) => {
			const sim = scenario(recorder, retention);
			expect(sim.upstream()).toBe(Number.POSITIVE_INFINITY);
			return new Set(sim.groups.slice(0, -1).map((g) => g.fates[0].state));
		};
		expect(states(30)).toEqual(new Set(["done"]));
		expect(states(2)).toEqual(new Set(["done", "lost"]));
	});

	test("each viewer skips, buffers, or backfills on its own budget", () => {
		const sim = scenario(VIEWERS, 5);
		const [operator, couch, archive] = [0, 1, 2];
		const skipped = (f: Fate) => f.state === "skipped";
		const late = (f: Fate) => f.state === "done" && f.late;
		expect(count(sim, operator, skipped)).toBeGreaterThan(count(sim, couch, skipped));
		expect(count(sim, archive, skipped)).toBe(0);
		expect(count(sim, archive, late)).toBeGreaterThan(count(sim, couch, late));
		// The operator's congested groups expire on arrival age, since their timestamps lag the wall clock.
		expect(sim.groups.some((g) => g.fates[operator].state === "skipped" && g.fates[operator].clock === "arrival")).toBe(
			true,
		);
	});

	test("a wider budget can't recover what the publisher already evicted", () => {
		const narrow = scenario(VIEWERS, 5);
		const wide = scenario(
			VIEWERS.map((v) => (v.name === "archive" ? { ...v, maxAge: 300 } : v)),
			5,
		);
		const got = (sim: Sim) => sim.groups.filter((g) => g.fates[2].state === "done").map((g) => g.sequence);
		expect(got(wide)).toEqual(got(narrow));
		expect(narrow.groups.some((g) => g.evicted && g.uplink.state === "evicted")).toBe(true);
	});

	test("nobody wanting old groups means the publisher never sends them", () => {
		const sim = scenario(
			VIEWERS.map((v) => ({ ...v, maxAge: 0.5 })),
			30,
		);
		expect(sim.groups.some((g) => g.uplink.state === "expired")).toBe(true);
		expect(sim.groups.some((g) => g.evicted)).toBe(false);
	});

	test("lowering Publisher Max Age drops the backlog it no longer keeps before sending more of it", () => {
		const sim = new Sim(
			VIEWERS.map((v) => ({ ...v })),
			30,
		);
		run(sim, 5);
		sim.congest();
		run(sim, CONGESTION);
		// Superseded long enough ago that a 2 s retention no longer keeps them.
		const stale = sim.groups.filter((g) => g.uplink.state === "active" && g.sequence + 1 < sim.t - 2.5);
		expect(stale.length).toBeGreaterThan(0);
		const sent = stale.map((g) => g.sent);
		sim.retention = 2;
		sim.step(1); // enough uplink to finish every one of them
		stale.forEach((g, i) => {
			expect(g.evicted).toBe(true);
			expect(g.uplink).toEqual({ state: "evicted" });
			expect(g.sent).toBe(sent[i]);
		});
	});

	test("a viewer whose budget covers Publisher Max Age never skips: the publisher evicts first", () => {
		// The publisher's clocks run ahead of the relay's, so whatever this viewer's budget expires at the relay has
		// already left the publisher's cache, even when both limits pass on the same tick.
		for (const retention of [1, 2, 3, 5]) {
			for (const extra of [0, 0.5]) {
				const sim = scenario(
					VIEWERS.map((v) => (v.name === "couch" ? { ...v, maxAge: retention + extra } : v)),
					retention,
				);
				expect(sim.groups.filter((g) => g.fates[1].state === "skipped").map((g) => g.sequence)).toEqual([]);
			}
		}
	});

	test("groups the publisher stops sending because nobody wants them read as skips, not as gone upstream", () => {
		// The widest budget (4 s) is under Publisher Max Age (5 s), so the backlog is dropped as unwanted, never evicted.
		const sim = scenario(
			VIEWERS.map((v) => (v.name === "archive" ? { ...v, maxAge: 2 } : v)),
			5,
		);
		expect(sim.groups.some((g) => g.uplink.state === "expired")).toBe(true);
		for (const viewer of [0, 1, 2]) {
			expect(count(sim, viewer, (f) => f.state === "lost")).toBe(0);
			expect(count(sim, viewer, (f) => f.state === "pending")).toBeLessThanOrEqual(1);
		}
		expect(count(sim, 1, (f) => f.state === "skipped")).toBeGreaterThan(0);
	});

	test("the publisher evicts groups past its max age even after the relay has them whole", () => {
		const sim = new Sim(
			VIEWERS.map((v) => ({ ...v })),
			5,
		);
		run(sim, 20);
		const evicted = sim.groups.filter((g) => g.evicted).map((g) => g.sequence);
		for (const g of sim.groups) {
			// Group g is superseded once g + 1 starts; the publisher keeps it until that is 5 s old.
			expect(g.evicted).toBe(sim.t - (g.sequence + 1) * GROUP >= 5);
			expect(g.fates.every((f) => f.state === "done" || g === sim.groups.at(-1))).toBe(true);
		}
		// Raising its max age doesn't bring them back.
		sim.retention = 30;
		sim.step(0);
		expect(sim.groups.filter((g) => g.evicted).map((g) => g.sequence)).toEqual(evicted);
	});

	test("lowering Publisher Max Age evicts groups whose upload already expired, keeping their skips", () => {
		// The widest budget (4 s) is under Publisher Max Age (5 s), so the backlog's uploads expire before eviction.
		const sim = new Sim(
			VIEWERS.map((v) => (v.name === "archive" ? { ...v, maxAge: 2 } : v)),
			5,
		);
		run(sim, 5);
		sim.congest();
		run(sim, CONGESTION + 1);
		const expired = sim.groups.filter((g) => g.uplink.state === "expired" && !g.evicted);
		expect(expired.length).toBeGreaterThan(0);
		const before = expired.map((g) => ({ uplink: { ...g.uplink }, fates: g.fates.map((f) => ({ ...f })) }));
		sim.retention = 2;
		sim.step(0);
		expired.forEach((g, i) => {
			expect(g.evicted).toBe(true);
			expect(g.uplink).toEqual(before[i].uplink);
			expect(g.fates).toEqual(before[i].fates);
		});
	});

	test("in congestion the widest budget's skips are the publisher's, since its clocks lead the relay's", () => {
		const sim = scenario(
			VIEWERS.map((v) => (v.name === "archive" ? { ...v, maxAge: 2 } : v)),
			5,
		);
		const skips = sim.groups.map((g) => g.fates[1]).filter((f) => f.state === "skipped");
		expect(skips.length).toBeGreaterThan(0);
		for (const f of skips) expect(f).toMatchObject({ hop: "publisher" });
		// Narrower budgets expire at the relay first.
		expect(sim.groups.some((g) => g.fates[2].state === "skipped" && g.fates[2].hop === "relay")).toBe(true);
	});

	test("narrowing every budget while paused skips at the hop whose clock fired first", () => {
		const sim = new Sim(
			VIEWERS.map((v) => ({ ...v })),
			30,
		);
		run(sim, 5);
		sim.congest();
		run(sim, 3);
		// Pause as the live group turns 0.5 s old at the publisher: younger at the relay, which got it a tick later.
		const target = Math.floor(sim.t) + 1.5 + 1e-6;
		while (sim.t + 1 / 30 < target) sim.step(1 / 30);
		sim.step(target - sim.t);
		const live = sim.groups[sim.groups.length - 1];
		const boundary = sim.groups[sim.groups.length - 2];
		const pending = (g: (typeof sim.groups)[number]) => g.fates[2].state === "pending";
		// Older groups the recorder still waits on are already more than 0.5 s old at the relay.
		const older = sim.groups.filter((g) => g.sequence < boundary.sequence && pending(g));
		expect(older.length).toBeGreaterThan(0);
		expect(pending(boundary)).toBe(true);
		for (const v of sim.viewers) v.maxAge = 0.5;
		sim.step(0);
		for (const g of older) expect(g.fates[2]).toMatchObject({ state: "skipped", hop: "relay" });
		// Only the publisher's clock has expired the group just before the live one.
		expect(boundary.uplink).toEqual({ state: "expired", clock: "timestamp" });
		for (const f of boundary.fates) expect(f).toEqual({ state: "skipped", clock: "timestamp", hop: "publisher" });
		expect(pending(live)).toBe(true);
		// Widening the recorder again brings none of it back.
		const settled = [...older, boundary];
		const fates = settled.map((g) => structuredClone(g.fates));
		sim.viewers[2].maxAge = 60;
		run(sim, 1);
		expect(settled.map((g) => g.fates)).toEqual(fates);
	});

	test("a zero step applies a lowered budget at once", () => {
		const sim = new Sim(
			VIEWERS.map((v) => ({ ...v })),
			30,
		);
		run(sim, 5);
		sim.congest();
		run(sim, 4);
		const pending = () => count(sim, 2, (f) => f.state === "pending");
		expect(pending()).toBeGreaterThan(1);
		sim.viewers[2].maxAge = 0;
		sim.step(0);
		expect(pending()).toBe(1);
	});

	test("the uplink sends each media second once, however many viewers", () => {
		const sim = scenario(VIEWERS, 5);
		for (const g of sim.groups) expect(g.sent).toBeLessThanOrEqual(GROUP + 1e-9);
	});
});

describe("overdue", () => {
	test("the live group in progress is never overdue", () => {
		expect(overdue(5, 5.9)).toBe(false);
		expect(overdue(5, 6.25)).toBe(false);
		expect(overdue(5, 6.3)).toBe(true);
	});

	test("congestion leaves overdue groups still pending, which the summary must not call on time", () => {
		const sim = new Sim(
			VIEWERS.map((v) => ({ ...v })),
			30,
		);
		run(sim, 5);
		sim.congest();
		run(sim, 1.5);
		const waiting = sim.groups.filter((g) => g.fates[1].state === "pending" && overdue(g.sequence, sim.t));
		expect(waiting.length).toBeGreaterThan(0);
	});
});
