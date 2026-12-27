import { expect, test } from "bun:test";
import fc from "fast-check";
import { decodeHash, defaults, encodeHash, Harness } from "./harness";
import { MTU, RTT } from "./link";
import { Cubic } from "./tcp";

test("permalinks and traces round-trip independently of rendering cadence", () => {
	fc.assert(
		fc.property(
			fc.record({
				preset: fc.constantFrom("clean", "cellular-step", "av-bloat", "deep-cellular"),
				seed: fc.integer({ min: 0, max: 0xffff_ffff }),
				capKbps: fc.integer({ min: 300, max: 8000 }),
				queueDepth: fc.constantFrom(1, 4, 16, 64),
				jitterMs: fc.constantFrom(0, 30, 150),
				maxAgeMs: fc.constantFrom(250, 500, 2000),
				transport: fc.constantFrom("quic", "qmux"),
				hls: fc.constantFrom("hls", "ll-hls"),
			}),
			(settings) => {
				const decoded = decodeHash(encodeHash(settings));
				expect(decoded).toEqual(settings);
				const a = new Harness(settings);
				const b = new Harness(decoded);
				for (const ms of [500, 2000, 8000, 1000]) {
					b.advance(13);
					expect(a.advance(ms)).toEqual(b.advance(ms - 13));
				}
			},
		),
		{ seed: 3, numRuns: 8 },
	);
	for (const hash of [
		"",
		"#sim=bad",
		`${encodeHash(defaults)},x`,
		encodeHash(defaults).replace("clean", "constructor"),
		encodeHash(defaults).replace(",3,", ",-1,"),
		encodeHash(defaults).replace("8000", "NaN"),
	])
		expect(() => decodeHash(hash)).toThrow();
});

test("clean renders contiguous real frames on both transports and both HLS modes", () => {
	for (const options of [
		{ transport: "quic", hls: "ll-hls" },
		{ transport: "qmux", hls: "hls" },
	] as const) {
		const h = new Harness({ ...options, queueDepth: 1 });
		const s = h.advance(8000);
		for (const lane of [s.moq, s.webrtc, s.hls]) {
			expect(lane.frameId).toBeGreaterThan(0);
			expect(lane.audioId).toBeGreaterThan(0);
			expect(lane.frameId).toBe(lane.rendered - 1);
			expect(lane.router.tailDrops).toBe(0);
			expect(lane.renderedPct).toBe(100);
			expect(lane.freezes).toBe(0);
			expect(lane.stallPct).toBe(0);
			expect(lane.rung).toBe(720);
		}
		expect(s.hls.latencyMs).toBeGreaterThan(options.hls === "hls" ? 2000 : 250);
		const settled = h.advance(15000);
		for (const lane of [settled.moq, settled.webrtc, settled.hls]) expect(lane.rendered).toBe(15 * 30);
	}
});

test("flooding one router cannot affect another lane, even its jitter draws", () => {
	const settings = { ...defaults, jitterMs: 150, queueDepth: 1 } as const;
	const h = new Harness(settings);
	for (let i = 0; i < h.moq.link.slots + 2; i++) h.moq.link.send({ bytes: MTU, arrive: () => {} });
	const control = new Harness(settings).advance(8000);
	const loaded = h.advance(8000);
	expect(loaded.moq.router.tailDrops).toBeGreaterThan(control.moq.router.tailDrops);
	expect(loaded.webrtc).toEqual(control.webrtc);
	expect(loaded.hls).toEqual(control.hls);
});

for (const preset of ["av-bloat", "deep-cellular"] as const) {
	test(`${preset}: QUIC can expire unsent work without tail loss and play audio through video pressure`, () => {
		const h = new Harness({ preset, queueDepth: 64, maxAgeMs: 250 });
		const long = new Harness({ preset, queueDepth: 64, maxAgeMs: 2000 });
		const s = h.advance(11251).moq;
		expect(s.router.tailDrops).toBe(0);
		expect(s.resets).toBe(1);
		expect(long.advance(11251).moq.resets).toBe(0);
		expect(s.renderedPct).toBeLessThan(100);
		expect(s.rung).toBe(180);
		expect(s.latencyMs).toBeLessThan(250);
		expect(s.audioId).toBeGreaterThan(11 * 50);
		const q = new Harness({ preset, queueDepth: 64, transport: "qmux" }).advance(13000).moq;
		expect(q.audioStalls).toBeGreaterThan(s.audioStalls);
		expect(q.stallPct).toBeGreaterThan(s.stallPct);
		expect(q.router.tailDrops).toBeGreaterThan(0);
		const recovered = h.advance(32000).moq;
		expect(recovered.renderedPct).toBe(100);
		expect(recovered.freezes).toBe(0);
	});
}

test("GCC steps down one rung per round, misses repair deadlines, then decodes a PLI key before the next GOP", () => {
	const h = new Harness({ preset: "av-bloat", queueDepth: 1 });
	const before = h.advance(10000).webrtc;
	expect(before.rung).toBe(720);
	expect(h.advance(RTT + 1).webrtc.rung).toBe(360);
	const broken = h.advance(60).webrtc;
	expect(broken.rung).toBe(180);
	expect(broken.nacks).toBeGreaterThan(0);
	expect(broken.plis).toBeGreaterThan(0);
	expect(broken.broken).toBe(true);
	expect(h.advance(RTT - 1).webrtc.frameId).toBe(broken.frameId);
	const repaired = h.advance(360).webrtc;
	expect(repaired.broken).toBe(false);
	expect(repaired.frameId).toBeGreaterThan(300);
	expect(repaired.renderedPct).toBeLessThan(100);
	expect(repaired.jitterBufferMs).toBeGreaterThan(before.jitterBufferMs);
	expect(h.advance(22000).webrtc.rung).toBe(720);
});

test("CUBIC reduces once by 0.7 per loss round, then probes back up", () => {
	const cc = new Cubic(4000);
	cc.loss(0);
	cc.loss(0);
	expect(cc.rate(0)).toBeCloseTo(2800);
	expect(cc.rate(1000)).toBeGreaterThan(cc.rate(0));
});

test("HLS must drain the entire in-flight segment before ABR, then catches up", () => {
	const classic = new Harness({ preset: "av-bloat", hls: "hls" });
	const ll = new Harness({ preset: "av-bloat" });
	expect(ll.advance(1000).hls.frameId).toBeDefined();
	expect(classic.advance(1000).hls.frameId).toBeUndefined();
	const waiting = classic.advance(12000).hls;
	expect(waiting.downloadedMs).toBe(8000);
	expect(waiting.rung).toBe(720);
	expect(waiting.router.tailDrops).toBeGreaterThan(0);
	expect(waiting.stallPct).toBeGreaterThan(0);
	const resumed = classic.advance(13000).hls;
	expect(resumed.downloadedMs).toBe(10000);
	expect(resumed.rung).toBe(180);
	expect(resumed.driftMs).toBeGreaterThan(waiting.driftMs);
	expect(classic.advance(20000).hls.driftMs).toBeLessThan(resumed.driftMs);
	const parts = ll.advance(12000).hls;
	expect(parts.downloadedMs % 250).toBe(0);
	expect(parts.downloadedMs).toBeGreaterThan(waiting.downloadedMs);
	expect(parts.stallPct).toBeGreaterThan(0);
});

test("5 s hide allows one-way propagation, drains existing data and measures every rejoin", () => {
	const h = new Harness({ preset: "av-bloat", queueDepth: 64 });
	const before = h.advance(10040);
	expect(before.moq.router.packets).toBeGreaterThan(0);
	h.setHidden(true);
	const unsubscribe = h.advance(RTT / 2);
	expect(unsubscribe.moq.hiddenVideoSent).toBeGreaterThan(0);
	const hidden = h.advance(5000 - RTT / 2);
	expect(hidden.moq.subscribed).toBe(false);
	expect(hidden.moq.hiddenVideoSent).toBe(unsubscribe.moq.hiddenVideoSent);
	expect(hidden.moq.hiddenVideoRetransmitted).toBe(0);
	expect(hidden.moq.hiddenVideoDrained).toBeGreaterThan(hidden.moq.hiddenVideoSent);
	expect(hidden.moq.frameId).toBe(before.moq.frameId);
	expect(hidden.moq.audioId).toBeGreaterThan(14 * 50);
	expect(hidden.webrtc.hiddenVideoSent).toBeGreaterThan(0);
	expect(hidden.hls.hiddenVideoSent).toBeGreaterThan(0);
	h.setHidden(false);
	const joined = h.advance(1500);
	for (const lane of [joined.moq, joined.webrtc, joined.hls]) {
		expect(lane.rejoinMs).toBeGreaterThanOrEqual(0);
		expect(lane.rejoinMs).toBeLessThan(1500);
	}
});

test("async playback samples only the replacement MoQ HUD, paused jumps stay synchronous", async () => {
	const h = new Harness();
	const control = new Harness();
	expect(h.advance(8000)).toEqual(control.advance(8000));
	const calls: number[] = [];
	const detach = h.attachLiveMoqLane({
		async sample(ms, hidden) {
			calls.push(ms);
			expect(hidden).toBe(true);
			return { ...h.moq.snapshot(), frameId: 123 };
		},
	});
	h.setHidden(true);
	control.setHidden(true);
	const live = await h.advanceLive(10);
	const sync = control.advance(10);
	expect(live).toEqual({ ...sync, moq: { ...sync.moq, frameId: 123 } });
	expect(h.advance(500)).toEqual(control.advance(500));
	detach();
	detach();
	expect(await h.advanceLive(50)).toEqual(control.advance(50));
	expect(calls).toEqual([8010]);
});

test("qmux repairs holes already committed to TCP through unsubscribe", () => {
	const h = new Harness({ preset: "av-bloat", queueDepth: 1, transport: "qmux" });
	const before = h.advance(10040).moq;
	expect(before.router.tailDrops).toBeGreaterThan(0);
	h.setHidden(true);
	const unsub = h.advance(RTT / 2).moq;
	const hidden = h.advance(5000 - RTT / 2).moq;
	expect(hidden.hiddenVideoSent).toBe(unsub.hiddenVideoSent);
	expect(hidden.hiddenVideoRetransmitted).toBeGreaterThan(unsub.hiddenVideoRetransmitted);
	expect(hidden.audioId).toBeGreaterThan(14 * 50);
	h.setHidden(false);
	expect(h.advance(2500).moq.rejoinMs).toBeDefined();
});
