// The simulated drone survey most /huh diagrams draw. Everything is a pure function of the capture time, so every view
// of one timestamp agrees: a frozen picture is frozen because its data is missing, not because it's a different take.

/** Pixels the ground scrolls per second, on a picture WIDTH pixels wide. */
export const GROUND_SPEED = 64;
export const WIDTH = 160;
export const HEIGHT = 80;
export const GROUND_Y = 64;

/** Survey markers along the ground, and how often the cat sits in place of one: every 12 seconds. */
export const MARKER = 32;
const CAT_EVERY = 24;

/** Seconds from one midday to the next. The short day makes a stale frame obvious. */
export const DAY = 24;

const TAU = 2 * Math.PI;
const { sin, cos } = Math;

/** Daylight at `t` seconds, from midnight (0) to midday (1). */
export const daylight = (t: number) => 0.5 + 0.5 * cos((t / DAY) * TAU);

/** The drone's pose in the picture at `t` seconds: smooth, and slow to repeat. */
export function pose(t: number) {
	const reach = WIDTH / 192;
	return {
		x: WIDTH / 2 + reach * (42 * sin(t * 0.83) + 12 * sin(t * 2.1 + 1)),
		y: 30 + 8 * sin(t * 1.37 + 0.5) + 4 * sin(t * 3.3),
		vx: reach * (42 * 0.83 * cos(t * 0.83) + 12 * 2.1 * cos(t * 2.1 + 1)),
		vy: 8 * 1.37 * cos(t * 1.37 + 0.5) + 4 * 3.3 * cos(t * 3.3),
		scale: 1 + 0.14 * sin(t * 0.57),
	};
}

/** The same flight in real units: meters, meters per second, and degrees. */
export function telemetry(t: number) {
	const p = pose(t);
	return {
		altitude: 18 + (GROUND_Y - p.y) * 0.45,
		speed: (GROUND_SPEED + p.vx) * 0.22,
		pitch: p.vy * 0.25,
		bank: p.vx * 0.23,
	};
}

/** Height of the ground at world position `x`. */
export const terrain = (x: number) => 6 + 4 * sin(x * 0.038 + 1) + 2 * sin(x * 0.11);

/** Whether the cat sits at survey marker `index`. */
export const isCat = (index: number) => index % CAT_EVERY === 0;

/** Pixels from the middle of the picture to the nearest cat at `t`; negative once it's behind. */
export function catOffset(t: number) {
	const center = t * GROUND_SPEED + WIDTH / 2;
	const spacing = MARKER * CAT_EVERY;
	return Math.round(center / spacing) * spacing - center;
}

export interface Group {
	index: number;
	start: number; // milliseconds, which is also the group's address on the wire
	end: number;
}

/** The group containing `ms` on a track whose groups cycle through `durations`. */
export function groupAt(durations: readonly number[], ms: number): Group {
	const period = durations.reduce((sum, d) => sum + d, 0);
	const cycle = Math.floor(ms / period);
	let start = cycle * period;
	for (const [i, d] of durations.entries()) {
		if (ms < start + d) return { index: cycle * durations.length + i, start, end: start + d };
		start += d;
	}
	throw new Error(`no group holds ${ms} ms`);
}

/** Every group overlapping `[from, to)`, oldest first. */
export function groupsBetween(durations: readonly number[], from: number, to: number): Group[] {
	const out: Group[] = [];
	for (let g = groupAt(durations, from); g.start < to; g = groupAt(durations, g.end)) out.push(g);
	return out;
}

/** MM:SS.s, as burned into every camera frame. */
export function timecode(t: number) {
	const tenths = Math.floor(t * 10 + 1e-6);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${pad(Math.floor(tenths / 600))}:${pad(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
}
