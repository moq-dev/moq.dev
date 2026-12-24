import { describe, expect, test } from "bun:test";
import {
	catOffset,
	DAY,
	daylight,
	GROUND_SPEED,
	groupAt,
	groupsBetween,
	isCat,
	MARKER,
	timecode,
	WIDTH,
} from "./flight";

describe("groups", () => {
	test("cycle through their durations", () => {
		const groups = [1500, 3000, 1000];
		expect(groupsBetween(groups, 0, 6000).map((g) => g.start)).toEqual([0, 1500, 4500, 5500]);
		expect(groupAt(groups, 5499)).toEqual({ index: 2, start: 4500, end: 5500 });
		expect(groupAt(groups, 5500)).toEqual({ index: 3, start: 5500, end: 7000 });
	});

	test("tile the timeline, each holding exactly the moments inside it", () => {
		for (const durations of [[500], [1000], [1500, 3000, 1000, 2500, 2000]]) {
			let end = 0;
			for (const g of groupsBetween(durations, 0, 60_000)) {
				expect(g.start).toBe(end);
				for (const at of [g.start, (g.start + g.end) / 2, g.end - 1]) expect(groupAt(durations, at)).toEqual(g);
				end = g.end;
			}
		}
	});
});

test("the cat passes the middle of the picture where its marker does", () => {
	const at = (24 * MARKER - WIDTH / 2) / GROUND_SPEED;
	expect(isCat(24)).toBe(true);
	expect(catOffset(at)).toBeCloseTo(0);
	expect(catOffset(at - 0.5)).toBeCloseTo(GROUND_SPEED / 2);
	expect(catOffset(at + 0.5)).toBeCloseTo(-GROUND_SPEED / 2);
});

test("a day runs from midday to midnight and back", () => {
	expect(daylight(0)).toBeCloseTo(1);
	expect(daylight(DAY / 2)).toBeCloseTo(0);
	expect(daylight(DAY)).toBeCloseTo(1);
});

test("timecodes count tenths without float drift", () => {
	expect(timecode(0)).toBe("00:00.0");
	expect(timecode(61.3)).toBe("01:01.3");
	expect(timecode(0.7 + 0.1)).toBe("00:00.8");
});
