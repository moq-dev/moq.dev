import { describe, expect, test } from "bun:test";
import { abr, resolve, stamp, TRACKS } from "./stamp";

const [P480, P1080, AUDIO] = TRACKS;

describe("resolve", () => {
	test("finds the group containing a timestamp on each track", () => {
		expect(resolve(P480, stamp(P480, 241.7)).sequence).toBe(120);
		expect(resolve(P1080, stamp(P1080, 241.7)).sequence).toBe(80);
		expect(resolve(AUDIO, stamp(AUDIO, 241.7)).sequence).toBe(241);
	});

	test("a boundary belongs to the group that starts there", () => {
		expect(resolve(P1080, 243_000_000)).toEqual({ sequence: 81, start: 243_000_000, end: 246_000_000 });
		expect(resolve(P1080, 242_999_999).sequence).toBe(80);
	});

	test("matches a scan of the track's groups", () => {
		for (const track of TRACKS) {
			const span = track.group * track.timescale;
			for (let ts = 0; ts < 20 * track.timescale; ts += Math.floor(track.timescale / 7)) {
				let sequence = 0;
				while ((sequence + 1) * span <= ts) sequence++;
				expect(resolve(track, ts).sequence).toBe(sequence);
			}
		}
	});

	test("refuses timestamps that aren't wire integers", () => {
		expect(() => resolve(AUDIO, -1)).toThrow();
		expect(() => resolve(AUDIO, 1.5)).toThrow();
	});
});

describe("abr", () => {
	test("starts the new rendition at its keyframe and presents from the switch moment", () => {
		const s = abr(P480, P1080, 244.5);
		expect(s.from.sequence).toBe(122);
		expect(s.to.sequence).toBe(81);
		expect(s.decodeOnly).toBeCloseTo(1.5, 6);
	});

	test("a switch on a keyframe decodes nothing extra", () => {
		expect(abr(P480, P1080, 246).decodeOnly).toBe(0);
	});
});
