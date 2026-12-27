import { expect, test } from "bun:test";
import fc from "fast-check";
import { defaults } from "./harness";
import { ImpairedLink, MTU, RTT } from "./link";
import { capture, LADDER, OPUS_KBPS, videoKbps } from "./media";

test("each GOP and its 50 Opus packets spend exactly the advertised bits", () => {
	for (const rung of LADDER) {
		const frames = { audio: 0, video: 0 };
		const bits = { audio: 0, video: 0 };
		for (let ms = 0; ms < 1000; ms++)
			capture(ms, rung, (f) => {
				expect(f.at).toBe(ms);
				expect(f.id).toBe(frames[f.kind]++);
				expect(f.key).toBe(f.kind === "video" && ms === 0);
				bits[f.kind] += 8 * f.bytes;
			});
		expect(frames).toEqual({ audio: 50, video: 30 });
		expect(bits).toEqual({ audio: OPUS_KBPS * 1000, video: videoKbps[rung] * 1000 });
	}
});

test("full FIFO is the only loss, propagation jitter changes neither service nor admission", () => {
	fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 0xffff_ffff }),
			fc.constantFrom(1, 4, 16, 64),
			fc.integer({ min: 300, max: 8000 }),
			fc.array(fc.record({ size: fc.integer({ min: 1, max: MTU }), pause: fc.integer({ min: 0, max: 3 }) }), {
				minLength: 1,
			}),
			(seed, queueDepth, capKbps, events) => {
				const jitter = new ImpairedLink({ ...defaults, seed, capKbps, queueDepth, jitterMs: 150 });
				const plain = new ImpairedLink({ ...defaults, seed, capKbps, queueDepth });
				const accepted: number[] = [];
				const received: number[] = [];
				const times = new Map<number, number>();
				let drops = 0;
				const tick = () => {
					plain.tick();
					jitter.tick();
				};
				// Include a burst large enough to fill even the deepest queue.
				const send = (id: number, bytes: number) => {
					const { packets, slots } = plain.stats();
					const ok = packets < slots;
					if (ok) accepted.push(id);
					else drops++;
					expect(plain.send({ bytes, arrive: () => times.set(id, plain.now) })).toBe(ok);
					expect(jitter.send({ bytes, arrive: () => received.push(id) })).toBe(ok);
				};
				for (let i = 0; i < plain.slots + 2; i++) send(i, MTU);
				for (const [i, e] of events.entries()) {
					for (let ms = 0; ms < e.pause; ms++) tick();
					send(plain.slots + 2 + i, e.size);
				}
				const drain = Math.ceil(plain.delayMs) + RTT / 2 + 150;
				for (let i = 0; i < drain; i++) tick();
				expect(plain.stats().tailDrops).toBe(drops);
				expect([...times.keys()]).toEqual(accepted);
				expect(received.sort((a, b) => a - b)).toEqual(accepted);
				expect(jitter.stats()).toEqual(plain.stats());
			},
		),
		{ seed: 3 },
	);
});

test("one packet of burst credit, exact service time and one-way flight across a rate change", () => {
	const link = new ImpairedLink({ ...defaults, preset: "deep-cellular", queueDepth: 4 });
	while (link.now < 9999) link.tick();
	const delivered: number[] = [];
	for (let i = 0; i < 3; i++) link.send({ bytes: MTU, arrive: () => delivered.push(link.now) });
	expect(link.stats().bytes).toBe(2 * MTU);
	link.tick();
	expect(link.kbps).toBe(300);
	// 1000 bits served before the step. The two full payloads still need
	// 8600 and 18200 bits respectively at 300 bits/ms.
	expect(link.delayMs).toBeCloseTo(18200 / 300);
	while (link.now < 10100) link.tick();
	expect(delivered).toEqual([10019, 10049, 10081]);
	expect(link.delayMs).toBe(0);
});

test("the jitter stream varies with the seed, including seed zero", () => {
	const run = (seed: number) => {
		const link = new ImpairedLink({ ...defaults, jitterMs: 30, seed });
		const arrivals: number[] = [];
		for (let i = 0; i < 10; i++) link.send({ bytes: 80, arrive: () => arrivals.push(link.now) });
		while (link.now < 50) link.tick();
		expect(arrivals).toHaveLength(10);
		expect(arrivals.every((t) => t >= 20 && t <= 50)).toBe(true);
		return arrivals;
	};
	expect(run(0)).toEqual(run(0));
	expect(run(0)).not.toEqual(run(3));
});
