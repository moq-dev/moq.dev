// Section 2's model: tracks sharing one congested link, served strictly in priority order. Live media goes first, and
// whatever capacity is left refills what each track missed, newest group first. Times are milliseconds and rates kb/s,
// which is also bits per millisecond.
import type { Track } from "./feeds";
import { groupAt } from "./flight";

export interface Gap {
	from: number;
	to: number;
}

export interface Flow {
	track: Track;
	wait: number; // how far behind live the viewer plays it
	gaps: Gap[]; // media that hasn't arrived, oldest first
}

export interface Link {
	now: number;
	flows: Flow[]; // most urgent first
	cuts: number[]; // when each active slowdown ends
}

/** How much media a viewer keeps, and the timeline shows. */
export const HISTORY = 12_000;
/** One delivery step, which divides every group and slowdown. */
export const STEP = 25;

/** What the link carries while congested, before each cut halves it. */
const LIVE = 6_000;
/** What it carries with nothing in the way, so a backlog refills in a burst. */
export const PEAK = 18_000;
const HOLD = 4_000;
const RELEASE = 2_500;
const TAPER = 1_000;

/** How far behind live each track plays at first: a slower track gets more room to catch up in. */
const WAIT: Record<string, number> = { telemetry: 100, scout: 700, lidar: 450, thermal: 100, camera: 200 };

export function open(tracks: readonly Track[]): Link {
	return {
		now: 2 * HISTORY,
		flows: tracks.map((track) => ({ track, wait: WAIT[track.name] ?? 0, gaps: [] })),
		cuts: [],
	};
}

/** Halves the link for a few seconds. Cuts stack. */
export function congest(link: Link) {
	link.cuts.push(link.now + HOLD);
}

/** Moves the flow at `from` up (-1) or down (+1) one rank, if it can. */
export function move(link: Link, from: number, by: -1 | 1) {
	const { flows } = link;
	const to = from + by;
	if (to < 0 || to >= flows.length) return;
	[flows[from], flows[to]] = [flows[to], flows[from]];
}

function smooth(x: number, from: number, to: number) {
	const k = Math.max(0, Math.min(1, (x - from) / (to - from)));
	return k * k * (3 - 2 * k);
}

// Each cut lifts on its own, and only the last one reopens the spare capacity.
function capacity({ now, cuts }: Link) {
	const last = cuts.at(-1);
	if (last === undefined) return PEAK;
	const live = cuts.reduce((c, end) => c * (0.5 + 0.5 * smooth(now, end, end + RELEASE)), LIVE);
	return live + (PEAK - LIVE) * smooth(now, last + 1000, last + RELEASE);
}

// The rate that refills `flow`, slowing to a stop as the last of its backlog lands (v² = 2ad).
function refill(flow: Flow) {
	const bits = flow.gaps.reduce((sum, g) => sum + (g.to - g.from) * flow.track.kbps, 0);
	return Math.min(bits / STEP, Math.sqrt((2 * (PEAK - LIVE) * bits) / TAPER));
}

/** What each flow gets right now: every live track first, in rank order, then every backlog. */
export function schedule(link: Link) {
	const rates = link.flows.map(() => 0);
	let left = capacity(link);
	const give = (i: number, want: number) => {
		const got = Math.min(left, want);
		rates[i] += got;
		left -= got;
	};
	for (const [i, f] of link.flows.entries()) give(i, f.track.kbps);
	for (const [i, f] of link.flows.entries()) give(i, refill(f));
	return { rates, total: rates.reduce((sum, r) => sum + r, 0) };
}

// Fills gaps with one step of delivery. A group can start arriving while an older one is still incomplete, but within
// a group the missing media always arrives in order.
function deliver(flow: Flow, now: number, kbps: number) {
	const { gaps, track } = flow;
	let budget = (STEP * kbps) / track.kbps; // in milliseconds of media
	const last = gaps.at(-1);
	if (last?.to === now && groupAt(track.groups, now).start !== now) last.to += STEP;
	else if (budget >= STEP) budget -= STEP;
	else gaps.push({ from: now, to: now + STEP });

	for (let gap = gaps.at(-1); gap && budget > 0; gap = gaps.at(-1)) {
		const fill = Math.min(budget, gap.to - gap.from);
		gap.from += fill;
		budget -= fill;
		if (gap.from < gap.to) break;
		gaps.pop();
	}

	const oldest = now + STEP - HISTORY;
	while (gaps.length && gaps[0].to <= oldest) gaps.shift();
	if (gaps.length) gaps[0].from = Math.max(gaps[0].from, oldest);
}

export function advance(link: Link) {
	const { rates } = schedule(link);
	for (const [i, f] of link.flows.entries()) deliver(f, link.now, rates[i]);
	link.now += STEP;
	while (link.cuts.length && link.cuts[0] + RELEASE <= link.now) {
		// Keep the taper going until the last backlog is in.
		if (link.cuts.length === 1 && link.flows.some((f) => f.gaps.length)) break;
		link.cuts.shift();
	}
}

/** The newest media at or before `at` the viewer holds, or undefined once it has aged out. */
export function sample(flow: Flow, now: number, at: number): number | undefined {
	let best = at;
	for (const gap of flow.gaps.toReversed()) {
		if (best > gap.to) break;
		if (best > gap.from) best = gap.from;
	}
	return best <= now - HISTORY && flow.gaps[0]?.from === now - HISTORY ? undefined : best;
}
