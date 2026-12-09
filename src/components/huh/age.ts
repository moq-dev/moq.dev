// Section 8's model: one broadcast through one relay to viewers with different `Subscriber Max Age` budgets.
//
// Expiration follows moq-lite: a group is never expired until a later group (its successor) has arrived at this
// hop, and then expires once either clock reaches the budget: its timestamp age (the newest frame's timestamp at
// this hop minus where its successor starts) or its arrival age (wall-clock time since its successor arrived here).
// The relay asks upstream for the widest budget any viewer wants, so the publisher sends each group once; the
// publisher's own retention (`Publisher Max Age`) still caps what anyone can get back.

export type Clock = "timestamp" | "arrival";

// A group this hop holds that has presented at least one frame and wasn't reset. Times are seconds; timestamps are
// media seconds.
export interface Present {
	sequence: number;
	arrived: number; // wall clock, when its first frame reached this hop
	first: number; // timestamp of its first frame
	newest: number; // timestamp of its newest frame so far
}

// Which clock expires group `sequence` at this hop under `maxAge`, if either has.
export function expiry(present: readonly Present[], sequence: number, now: number, maxAge: number): Clock | undefined {
	let successor: Present | undefined;
	let latest: Present | undefined;
	for (const p of present) {
		if (p.sequence > sequence && (!successor || p.sequence < successor.sequence)) successor = p;
		if (!latest || p.sequence > latest.sequence) latest = p;
	}
	// The latest group has no successor, so it never expires, even at a budget of zero.
	if (!successor || !latest) return undefined;
	// Its reach is where the successor starts, exclusive, so an age equal to the budget already expires it.
	if (latest.newest - successor.first >= maxAge) return "timestamp";
	if (now - successor.arrived >= maxAge) return "arrival";
	return undefined;
}

export const GROUP = 1; // media seconds per group
const FRAME = 1 / 30; // a group's last frame starts this long before the next group
export const NORMAL = 3; // uplink capacity, in media seconds per second: plenty of headroom
export const CONGESTED = 0.4; // less than real time, so the live edge falls behind
export const CONGESTION = 10; // seconds

export interface Viewer {
	name: string;
	maxAge: number;
}

export type Fate =
	| { state: "pending"; received: number } // media seconds of it received so far
	| { state: "done"; at: number; late: boolean }
	| { state: "skipped"; clock: Clock } // expired for this viewer, at the relay or upstream
	| { state: "lost" }; // the publisher evicted it before the relay had it all

// Why the publisher let a group go, for good: evicted from its cache, or (before the relay had it whole) older than
// anyone downstream asked for, by `clock`.
export type Drop = { why: "evicted" } | { why: "unwanted"; clock: Clock };

export interface Group {
	sequence: number;
	sent: number; // media seconds the relay has received
	arrived?: number; // when its first frame reached the relay
	dropped?: Drop;
	fates: Fate[]; // per viewer
}

export class Sim {
	t = 0;
	groups: Group[] = [];
	congestedUntil = Number.NEGATIVE_INFINITY;

	constructor(
		readonly viewers: Viewer[],
		public retention: number, // Publisher Max Age
	) {}

	// What the relay subscribes with upstream: the widest viewer budget, though the publisher only keeps
	// `retention` of it.
	upstream(): number {
		return Math.max(...this.viewers.map((v) => v.maxAge));
	}

	congest() {
		this.congestedUntil = this.t + CONGESTION;
	}

	congested(): boolean {
		return this.t < this.congestedUntil;
	}

	private produced(g: Group) {
		return Math.min(GROUP, Math.max(0, this.t - g.sequence * GROUP));
	}

	// The publisher's own view: every group it has started, frames up to now.
	private atPublisher(): Present[] {
		return this.groups
			.filter((g) => !g.dropped)
			.map((g) => ({
				sequence: g.sequence,
				arrived: g.sequence * GROUP,
				first: g.sequence * GROUP,
				newest: g.sequence * GROUP + Math.min(this.produced(g), GROUP - FRAME),
			}));
	}

	private atRelay(): Present[] {
		const out: Present[] = [];
		for (const g of this.groups) {
			// The relay keeps what it got whole, whatever the publisher did with it since.
			if (g.arrived === undefined || (g.dropped && !whole(g))) continue;
			const first = g.sequence * GROUP;
			out.push({ sequence: g.sequence, arrived: g.arrived, first, newest: first + Math.min(g.sent, GROUP - FRAME) });
		}
		return out;
	}

	// The publisher evicts what it no longer keeps, and stops sending what nobody downstream would take. Either is
	// final: raising a budget later doesn't bring a group back.
	private drop() {
		const pub = this.atPublisher();
		const wanted = this.upstream();
		for (const g of this.groups) {
			if (g.dropped) continue;
			if (expiry(pub, g.sequence, this.t, this.retention)) {
				g.dropped = { why: "evicted" };
				continue;
			}
			if (whole(g)) continue;
			const clock = expiry(pub, g.sequence, this.t, wanted);
			if (clock) g.dropped = { why: "unwanted", clock };
		}
	}

	step(dt: number) {
		// Drop at the last tick's time, under the current settings, before sending more: a group that expired by then
		// gets nothing more, while one the uplink finishes during this tick, as its successor starts, was finished in
		// time.
		this.drop();
		this.t += dt;
		while (this.groups.length === 0 || this.groups[this.groups.length - 1].sequence * GROUP + GROUP <= this.t) {
			const sequence = this.groups.length
				? this.groups[this.groups.length - 1].sequence + 1
				: Math.floor(this.t / GROUP);
			this.groups.push({ sequence, sent: 0, fates: this.viewers.map(() => ({ state: "pending", received: 0 })) });
		}

		// The uplink sends the newest group first, then fills in older ones with what's left. One copy, however many
		// viewers.
		let budget = (this.congested() ? CONGESTED : NORMAL) * dt;
		for (let i = this.groups.length - 1; i >= 0 && budget > 0; i--) {
			const g = this.groups[i];
			if (g.dropped) continue;
			const n = Math.min(budget, this.produced(g) - g.sent);
			if (n <= 0) continue;
			g.sent += n;
			g.arrived ??= this.t;
			budget -= n;
		}

		// Drop again at the new time, before the relay judges anything: the publisher's clocks run ahead of the
		// relay's, so a group that just crossed both limits was evicted upstream, not skipped here.
		this.drop();

		// The relay serves each viewer on its own budget.
		const relay = this.atRelay();
		for (const g of this.groups) {
			this.viewers.forEach((v, i) => {
				const fate = g.fates[i];
				if (fate.state !== "pending") return;
				// A group that arrived whole was forwarded whole, whatever its successor's arrival now expires.
				if (whole(g)) {
					g.fates[i] = { state: "done", at: this.t, late: this.t - (g.sequence + 1) * GROUP > 0.25 };
					return;
				}
				if (g.dropped?.why === "evicted") {
					g.fates[i] = { state: "lost" };
					return;
				}
				// An unwanted group was already older than the widest budget, so every viewer skips it on the clock that
				// expired it upstream.
				if (g.dropped) {
					g.fates[i] = { state: "skipped", clock: g.dropped.clock };
					return;
				}
				const clock = g.arrived === undefined ? undefined : expiry(relay, g.sequence, this.t, v.maxAge);
				if (clock) g.fates[i] = { state: "skipped", clock };
				else fate.received = g.sent;
			});
		}

		// Forget what scrolled out of view long ago.
		const keep = this.t - 60;
		while (this.groups.length && this.groups[0].sequence * GROUP < keep) this.groups.shift();
	}
}

// Whether the relay has all of a group.
function whole(g: Group): boolean {
	return g.sent >= GROUP - 1e-9;
}
