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
const LATE = 0.25; // seconds past a group's end before the viewer notices it's behind

// Whether group `sequence`, still undelivered at `now`, is already behind schedule; the live group in progress is not.
export const overdue = (sequence: number, now: number) => now - (sequence + 1) * GROUP > LATE;

export interface Viewer {
	name: string;
	maxAge: number;
}

// Where a skip was decided: the relay expired it on this viewer's budget, or the publisher stopped sending it first
// because it was older than the widest budget, which covers this viewer's.
export type Hop = "publisher" | "relay";

export type Fate =
	| { state: "pending"; received: number } // media seconds of it received so far
	| { state: "done"; at: number; late: boolean }
	| { state: "skipped"; clock: Clock; hop: Hop }
	| { state: "lost" }; // the publisher evicted it before the relay had it all

// The upload of one group, final once it leaves `active`: whole at the relay, cut off by publisher eviction, or cut
// off because it got older than the widest budget (`upstream()`) on `clock` before it finished.
export type Uplink =
	| { state: "active" }
	| { state: "complete" }
	| { state: "evicted" }
	| { state: "expired"; clock: Clock };

export interface Group {
	sequence: number;
	sent: number; // media seconds the relay has received
	arrived?: number; // when its first frame reached the relay
	evicted: boolean; // gone from the publisher's cache (`Publisher Max Age`), whatever the upload did
	uplink: Uplink;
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

	// The publisher's own view: every group still in its cache, frames up to now.
	private atPublisher(): Present[] {
		return this.groups
			.filter((g) => !g.evicted)
			.map((g) => ({
				sequence: g.sequence,
				arrived: g.sequence * GROUP,
				first: g.sequence * GROUP,
				newest: g.sequence * GROUP + Math.min(this.produced(g), GROUP - FRAME),
			}));
	}

	// The relay's view: every group that reached it, as far as it got, unless the publisher reset its upload.
	private atRelay(): Present[] {
		const out: Present[] = [];
		for (const g of this.groups) {
			if (g.arrived === undefined || g.uplink.state === "expired" || g.uplink.state === "evicted") continue;
			const first = g.sequence * GROUP;
			out.push({ sequence: g.sequence, arrived: g.arrived, first, newest: first + Math.min(g.sent, GROUP - FRAME) });
		}
		return out;
	}

	// Applies every expiry due now, under the current settings, in causal order; every outcome is final, so raising a
	// limit later brings nothing back. Publisher eviction goes first: its clocks run ahead of the relay's, so a group
	// crossing both limits on one tick is gone upstream. Then, for deadlines crossed while time passed, the uplink
	// expires under the widest budget before the relay judges its viewers, for the same reason. For a setting just
	// changed, the relay judges first: it acts on its own viewer's new budget at once, while the publisher only
	// learns the new widest budget from the relay, so a group already past it at the relay is skipped there.
	private settle(changed: boolean) {
		const pub = this.atPublisher();
		for (const g of this.groups) {
			if (g.evicted || !expiry(pub, g.sequence, this.t, this.retention)) continue;
			g.evicted = true;
			if (g.uplink.state === "active") g.uplink = { state: "evicted" };
		}
		if (changed) this.judge();
		this.expire(pub);
		if (!changed) this.judge();
	}

	// The relay serves each pending viewer on its own budget.
	private judge() {
		const relay = this.atRelay();
		for (const g of this.groups) {
			this.viewers.forEach((v, i) => {
				const fate = g.fates[i];
				if (fate.state !== "pending") return;
				// A group that arrived whole was forwarded whole, whatever its successor's arrival now expires.
				if (g.uplink.state === "complete") {
					g.fates[i] = { state: "done", at: this.t, late: overdue(g.sequence, this.t) };
					return;
				}
				if (g.uplink.state === "evicted") {
					g.fates[i] = { state: "lost" };
					return;
				}
				const clock = g.arrived === undefined ? undefined : expiry(relay, g.sequence, this.t, v.maxAge);
				if (clock) g.fates[i] = { state: "skipped", clock, hop: "relay" };
				else fate.received = g.sent;
			});
		}
	}

	// The publisher stops uploading what's older than the widest budget; whoever still waits on it skips it.
	private expire(pub: Present[]) {
		const wanted = this.upstream();
		for (const g of this.groups) {
			if (g.uplink.state !== "active") continue;
			const clock = expiry(pub, g.sequence, this.t, wanted);
			if (!clock) continue;
			g.uplink = { state: "expired", clock };
			g.fates = g.fates.map((f) => (f.state === "pending" ? { state: "skipped", clock, hop: "publisher" } : f));
		}
	}

	step(dt: number) {
		// Settle settings changed since the last tick, at its time, before sending more: a group that expired by then
		// gets nothing more, while one the uplink finishes during this tick, as its successor starts, was finished in
		// time.
		this.settle(true);
		this.t += dt;
		while (this.groups.length === 0 || this.groups[this.groups.length - 1].sequence * GROUP + GROUP <= this.t) {
			const sequence = this.groups.length
				? this.groups[this.groups.length - 1].sequence + 1
				: Math.floor(this.t / GROUP);
			this.groups.push({
				sequence,
				sent: 0,
				evicted: false,
				uplink: { state: "active" },
				fates: this.viewers.map(() => ({ state: "pending", received: 0 })),
			});
		}

		// The uplink sends the newest group first, then fills in older ones with what's left. One copy, however many
		// viewers.
		let budget = (this.congested() ? CONGESTED : NORMAL) * dt;
		for (let i = this.groups.length - 1; i >= 0 && budget > 0; i--) {
			const g = this.groups[i];
			if (g.uplink.state !== "active") continue;
			const n = Math.min(budget, this.produced(g) - g.sent);
			if (n <= 0) continue;
			g.sent += n;
			g.arrived ??= this.t;
			budget -= n;
			if (g.sent >= GROUP - 1e-9) g.uplink = { state: "complete" };
		}

		this.settle(false);

		// Forget what scrolled out of view long ago.
		const keep = this.t - 60;
		while (this.groups.length && this.groups[0].sequence * GROUP < keep) this.groups.shift();
	}
}
