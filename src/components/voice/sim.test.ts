import { describe, expect, test } from "bun:test";
import type { Panel } from "./diagram";
import { PANEL } from "./models/budget";
import { ANSWER, CUT, PANELS as INTERRUPT } from "./models/interrupt";
import { PANELS as STT } from "./models/stt";
import { PANELS as TTS } from "./models/tts";
import { arrival, FLIGHT, FRAME, frames, head, reach, type Segment, transmit } from "./sim";

// A seeded generator, so a failure reproduces.
function seeded(seed: number) {
	let state = seed;
	return () => {
		state = (Math.imul(state, 1103515245) + 12345) >>> 0;
		return state / 2 ** 32;
	};
}

const EPSILON = 1e-9;
const SHIPPED: Record<string, Panel> = {
	"stt webrtc": STT.webrtc,
	"stt moq": STT.moq,
	"tts webrtc": TTS.webrtc,
	"tts moq": TTS.moq,
	budget: PANEL,
	"interrupt same": INTERRUPT.same,
	"interrupt new": INTERRUPT.new,
};
const lanes = Object.entries(SHIPPED).flatMap(([name, panel]) =>
	[...panel.top, ...panel.bottom].map((track, i) => ({ name: `${name} lane ${i}`, segments: track.segments })),
);

const lost = (segments: Segment[]) => segments.filter((s) => s.lost !== undefined).map((s) => s.ts);
const defined = <T>(value: T | undefined): T => {
	if (value === undefined) throw new Error("expected a value");
	return value;
};

test("frames covers the duration with strictly increasing timestamps one FRAME apart", () => {
	for (let count = 0; count <= 200; count++) {
		const ts = frames(count * FRAME);
		expect(ts.length).toBe(count);
		ts.forEach((at, i) => {
			expect(at).toBeCloseTo(i * FRAME, 9);
			if (i) expect(at).toBeGreaterThan(ts[i - 1]);
		});
	}
});

test("transmit loses exactly what is sent during the loss, and resends it in order afterwards", () => {
	const random = seeded(1);
	for (let round = 0; round < 500; round++) {
		const ts = frames(random() * 4);
		const [offset, pace] = [random(), 0.1 + random()];
		const send = (at: number) => offset + at * pace;
		// Half the windows begin and end exactly on a packet, to pin down both ends.
		const edge = () => (ts.length && random() < 0.5 ? send(ts[Math.floor(random() * ts.length)]) : random() * 5);
		const [start, end] = [edge(), edge()].sort((a, b) => a - b);

		for (const retransmit of [false, true]) {
			const packets = transmit(ts, send, { start, end }, retransmit);
			expect(packets.map((p) => p.ts)).toEqual(ts);
			let previous = Number.NEGATIVE_INFINITY;
			for (const p of packets) {
				expect(p.sent).toBe(send(p.ts));
				expect(p.lost).toBe(start <= p.sent && p.sent < end);
				if (!p.lost || !retransmit) {
					expect(p.rtx).toBeUndefined();
					expect(arrival(p)).toBe(p.lost ? undefined : p.sent + FLIGHT);
					continue;
				}
				const rtx = defined(p.rtx);
				expect(rtx).toBeGreaterThanOrEqual(end);
				expect(rtx).toBeGreaterThan(previous);
				expect(arrival(p)).toBe(rtx + FLIGHT);
				previous = rtx;
			}
		}
	}
});

describe("head and reach", () => {
	// head() may only advance, and reach() must name the moment it got there.
	function check(segments: Segment[], random: () => number) {
		const last = Math.max(...segments.map((s) => Math.max(s.done ?? 0, s.lost ?? 0)));
		const times = Array.from({ length: 60 }, () => random() * (last + 1)).sort((a, b) => a - b);
		let previous = 0;
		for (const t of times) {
			const pos = head(segments, t);
			expect(pos).toBeGreaterThanOrEqual(previous);
			previous = pos;
		}

		for (const s of segments) {
			if (s.lost !== undefined) continue;
			const [start, done] = [defined(s.start), defined(s.done)];
			// Discarding what comes next, as an interruption does, moves the head on before this frame finishes.
			const discard = Math.min(...segments.filter((o) => o.ts > s.ts).map((o) => o.lost ?? Number.POSITIVE_INFINITY));
			for (const f of [0.1, 0.5, 0.9]) {
				const t = start + (done - start) * f;
				expect(reach(segments, head(segments, t))).toBeCloseTo(Math.min(t, discard), 9);
			}
		}

		const end = defined(segments.at(-1));
		for (const past of [0, 0.01, 100]) {
			expect(reach(segments, end.ts + FRAME + past)).toBeCloseTo(defined(end.lost ?? end.done), 9);
		}
	}

	test("agree on random in-order playback with stalls and losses", () => {
		const random = seeded(2);
		for (let round = 0; round < 300; round++) {
			let now = random();
			const segments = frames(FRAME * (1 + Math.floor(random() * 20))).map((ts): Segment => {
				now += random() < 0.5 ? 0 : random();
				if (random() < 0.25) return { ts, lost: now };
				const start = now;
				now += 0.01 + random() * 0.2;
				return { ts, start, done: now };
			});
			check(segments, random);
		}
	});

	test.each(lanes)("agree on $name", ({ segments }) => {
		check(segments, seeded(3));
	});

	test("have nowhere to go on an empty track", () => {
		expect(head([], 1)).toBe(0);
		expect(reach([], 1)).toBeUndefined();
	});
});

describe("shipped panels", () => {
	test.each(lanes)("$name has every frame before consuming it", ({ segments }) => {
		for (const s of segments) {
			if (s.lost !== undefined) continue;
			const [start, done] = [defined(s.start), defined(s.done)];
			expect(s.have ?? start).toBeLessThanOrEqual(start + EPSILON);
			expect(start).toBeLessThanOrEqual(done);
		}
	});

	test.each([
		["stt", STT],
		["tts", TTS],
	])("%s over WebRTC drops the packets in the loss window, and MoQ plays them all", (_, { webrtc, moq }) => {
		const dropped = (panel: Panel) => panel.packets.filter((p) => p.lost).map((p) => p.ts);
		expect(dropped(webrtc).length).toBeGreaterThan(0);
		// Both transports lose the same audio, so they're a fair comparison.
		expect(dropped(moq)).toEqual(dropped(webrtc));
		expect(lost(webrtc.bottom[0].segments)).toEqual(dropped(webrtc));
		expect(lost(moq.bottom[0].segments)).toEqual([]);
	});

	test("stt over MoQ recovers within its 5s budget", () => {
		for (const p of STT.moq.packets) expect(defined(arrival(p)) - p.sent - FLIGHT).toBeLessThanOrEqual(5);
	});

	test("each budget gives up on exactly the frames that arrive later than it allows", () => {
		const [impatient, patient] = PANEL.bottom.map((track) => track.segments);
		for (const [segments, budget] of [
			[impatient, 0.5],
			[patient, 5],
		] as const) {
			const late = PANEL.packets.filter((p) => defined(arrival(p)) > p.sent + FLIGHT + budget);
			expect(lost(segments)).toEqual(late.map((p) => p.ts));
		}
		expect(lost(impatient).length).toBeGreaterThan(0);
		expect(lost(patient)).toEqual([]);
	});

	test("interrupting with a new track discards the old one from CUT when the new one arrives", () => {
		const [old, fresh] = INTERRUPT.new.bottom.map((track) => track.segments);
		const swap = Math.min(...fresh.map((s) => defined(s.have)));
		for (const s of old) expect(s.lost).toBe(s.ts >= CUT ? swap : undefined);
		expect(old.some((s) => s.ts >= CUT)).toBe(true);
		expect(fresh[0].ts).toBe(CUT);
		// Nothing plays twice: the old track stops before the new one starts.
		const stopped = Math.max(...old.filter((s) => s.lost === undefined).map((s) => defined(s.done)));
		expect(defined(fresh[0].start)).toBeGreaterThanOrEqual(stopped - EPSILON);
	});

	test("interrupting on the same track queues the reply behind the whole answer", () => {
		const { segments } = INTERRUPT.same.bottom[0];
		expect(lost(segments)).toEqual([]);
		const answer = segments.filter((s) => s.ts < ANSWER);
		const reply = segments.filter((s) => s.ts >= ANSWER);
		expect(answer.length).toBe(frames(ANSWER).length);
		expect(reply.length).toBeGreaterThan(0);
		const finished = Math.max(...answer.map((s) => defined(s.done)));
		for (const s of reply) expect(defined(s.start)).toBeGreaterThanOrEqual(finished - EPSILON);
		// The reply had already arrived, so only the queue held it back.
		expect(defined(reply[0].have)).toBeLessThan(finished);
	});
});
