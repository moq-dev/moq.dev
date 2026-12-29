// Section 3's model: one camera track over a link that may not keep up, sent with one of two policies. "newest" sends
// the newest group first and resets an older group's unsent tail; "oldest" sends every frame in order, however late.
// Sizes are kilobits, bandwidth kb/s, and times seconds of media, which starts at zero on both clocks.

export const FPS = 15;
export const GOP = 15; // frames per group: a keyframe, then deltas
export const I_SIZE = 1200; // a keyframe is a whole picture
const P_SIZE = 200; // a delta is only what changed

/** What the track needs on average. */
export const RATE = (FPS * (I_SIZE + (GOP - 1) * P_SIZE)) / GOP;

export type Policy = "newest" | "oldest";

export interface Frame {
	group: number;
	index: number; // within its group; 0 is the keyframe
	ts: number; // when it was encoded
	size: number;
	sent: number;
	arrived?: number; // when its last byte was sent
	reset?: number; // when its stream was reset before it went out
}

/** How far behind a viewer falls before it gives up on the backlog, as a real player does. */
export const BEHIND = 10;
const KEEP = BEHIND + 2;

export class Sim {
	t = 0;
	frames: Frame[] = [];
	#next = 0;

	constructor(readonly policy: Policy) {}

	step(dt: number, bandwidth: number) {
		this.t += dt;
		for (; this.#next / FPS <= this.t; this.#next++) {
			const index = this.#next % GOP;
			const size = index === 0 ? I_SIZE : P_SIZE;
			this.frames.push({ group: Math.floor(this.#next / GOP), index, ts: this.#next / FPS, size, sent: 0 });
		}

		const waiting = () => this.frames.filter((f) => f.arrived === undefined && f.reset === undefined);
		const newest = this.frames[this.frames.length - 1].group;
		if (this.policy === "newest" || waiting().some((f) => f.ts < this.t - BEHIND)) {
			for (const f of waiting()) if (f.group < newest) f.reset = this.t;
		}

		// Frames are already in order, and resets leave "newest" only one group to send.
		let budget = bandwidth * dt;
		for (const f of waiting()) {
			if (budget <= 0) break;
			const take = Math.min(budget, f.size - f.sent);
			f.sent += take;
			budget -= take;
			if (f.sent >= f.size) f.arrived = this.t;
		}

		while (this.frames[0].ts < this.t - KEEP) this.frames.shift();
	}

	/** The newest frame the viewer can show: it and every frame before it in its group have arrived. */
	playable(): Frame | undefined {
		let best: Frame | undefined;
		let whole = false;
		for (const f of this.frames) {
			if (f.index === 0) whole = true;
			whole &&= f.arrived !== undefined;
			if (whole) best = f;
		}
		return best;
	}

	/** Seconds the viewer's newest picture trails the encoder. */
	behind(): number {
		const f = this.playable();
		return f ? this.t - f.ts : this.t;
	}
}
