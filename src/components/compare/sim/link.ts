import { jitterSource } from "./prng";

export const MTU = 1200;
export const RTT = 40;

// moq-dev/bench runner/fixtures/tc.json, profiles/epoch-1/scenarios.toml (scored
// window). Keep this lab's common RTT and selectable BDP and jitter on every path.
export const presets = {
	clean: { high: 8000, low: 8000, recover: 0 },
	"cellular-step": { high: 2000, low: 500, recover: 20_000 },
	"av-bloat": { high: 4000, low: 450, recover: 25_000 },
	"deep-cellular": { high: 1000, low: 300, recover: 20_000 },
} as const;

export interface Path {
	preset: keyof typeof presets;
	queueDepth: 1 | 4 | 16 | 64;
	jitterMs: 0 | 30 | 150;
	seed: number;
	capKbps: number;
}

export function capacity(path: Path, now: number) {
	const { high, low, recover } = presets[path.preset];
	return Math.min(path.capKbps, now >= 10_000 && now < recover ? low : high);
}

interface Datagram {
	bytes: number;
	arrive: () => void;
}

// One-packet token bucket, then propagation. A step changes service even for
// already queued packets. Resizing the tail never evicts anything in the FIFO.
export class ImpairedLink {
	private readonly fifo: Datagram[] = [];
	private readonly flight = new Map<number, (() => void)[]>();
	private readonly jitter;
	private tokens = MTU * 8;
	private queued = 0;
	private drops = 0;
	private clock = 0;

	constructor(readonly path: Readonly<Path>) {
		this.jitter = jitterSource(path.seed);
	}

	get now() {
		return this.clock;
	}
	get kbps() {
		return capacity(this.path, this.clock);
	}
	get slots() {
		return Math.ceil((this.kbps * RTT * this.path.queueDepth) / (8 * MTU));
	}
	get delayMs() {
		return Math.max(0, this.queued * 8 - this.tokens) / this.kbps;
	}

	stats() {
		const slots = this.slots;
		return {
			packets: this.fifo.length,
			slots,
			bytes: this.queued,
			fill: Math.min(1, this.fifo.length / slots),
			delayMs: this.delayMs,
			tailDrops: this.drops,
		};
	}

	send(packet: Datagram) {
		if (!Number.isInteger(packet.bytes) || packet.bytes < 1 || packet.bytes > MTU)
			throw new RangeError("Invalid datagram size");
		if (this.fifo.length >= this.slots) {
			this.drops++;
			return false;
		}
		this.queued += packet.bytes;
		this.fifo.push(packet);
		this.drain();
		return true;
	}

	private drain() {
		while (this.fifo.length && this.fifo[0].bytes * 8 <= this.tokens) {
			const packet = this.fifo.shift();
			if (!packet) break;
			this.tokens -= packet.bytes * 8;
			this.queued -= packet.bytes;
			const at = this.clock + RTT / 2 + this.jitter(this.path.jitterMs);
			const due = this.flight.get(at);
			if (due) due.push(packet.arrive);
			else this.flight.set(at, [packet.arrive]);
		}
	}

	tick() {
		this.tokens += this.kbps; // kbit/s = bits/ms
		this.clock++;
		this.drain();
		this.tokens = Math.min(this.tokens, MTU * 8);
		const due = this.flight.get(this.clock);
		if (!due) return;
		this.flight.delete(this.clock);
		for (const arrive of due) arrive();
	}
}
