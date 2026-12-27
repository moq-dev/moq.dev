import { expiry, type Present } from "../../huh/age";
import { Lane, Order, Stream } from "./engine";
import { capacity, type Path, RTT } from "./link";
import { capture, type Frame, fits, OPUS_KBPS, VIDEO_FPS } from "./media";
import { Cubic } from "./tcp";

interface Group extends Present {
	stream: Stream;
}

// moq-lite-07: one ordered stream per group. qmux has the same application
// priorities but all writes that entered TCP share its one delivery order.
export class MoqLane extends Lane {
	readonly transport: "quic" | "qmux";
	readonly maxAge: 250 | 500 | 2000;
	private readonly tcp?: Order;
	private readonly cubic?: Cubic;
	private readonly opus: Stream;
	private groups: Group[] = [];
	private repairs: Stream[] = [];
	private subscribed = true;
	private controls: { at: number; subscribe: boolean }[] = [];
	private generation = 0;
	private resets = 0;
	private rate: number;
	private estimate: number;
	private feedback = 0;

	constructor(
		path: Path,
		transport: "quic" | "qmux",
		private maxAgeMs: 250 | 500 | 2000,
	) {
		super(path, fits(capacity(path, 0)));
		this.transport = transport;
		this.maxAge = maxAgeMs;
		this.estimate = this.rate = this.link.kbps;
		if (transport === "qmux") {
			this.tcp = new Order();
			this.cubic = new Cubic(this.rate);
		}
		this.opus = new Stream(this.tcp ?? new Order());
	}

	override setHidden(hidden: boolean) {
		if (hidden === this.hidden) return;
		super.setHidden(hidden);

		this.controls.push({ at: this.now + RTT / 2, subscribe: !hidden });
	}

	private discard(group: Group) {
		if (!group.stream.pending) return;
		if (this.tcp) {
			group.stream.cancelWrites();
			if (group.stream.pending) this.repairs.push(group.stream);
		}
		this.resets++;
	}

	private write = (f: Frame) => {
		if (f.kind === "audio") {
			this.opus.write(f, this.play);
			return;
		}
		if (!this.subscribed) return;
		if (f.key) {
			const time = f.at / 1000;
			this.groups.unshift({
				sequence: f.id / VIDEO_FPS,
				arrived: time,
				first: time,
				newest: time,
				stream: new Stream(this.tcp ?? new Order()),
			});
		}
		const group = this.groups[0];
		if (!group) return; // Rejoining mid-GOP needs the next keyframe.
		group.newest = f.at / 1000;
		const generation = this.generation;
		group.stream.write(f, (video) => {
			if (generation === this.generation && this.subscribed) this.play(video);
		});
	};

	// Approximate bench/cc-sim KBR's standing queue target (one base RTT).
	// Model delayed delivery-rate feedback with the service rate sampled at
	// the previous round. Only back off on delay/loss. An app-limited sender
	// probes upward on cc-sim's 500 ms selection cadence.
	private observed = 0;
	private loss = false;
	private control() {
		if (this.now % RTT) return;
		if (this.loss || this.feedback > RTT) {
			this.estimate = Math.min(this.estimate, this.observed);
			// Leave room to drain queued bytes while keeping Opus live.
			this.rate = Math.max(OPUS_KBPS, (this.estimate * RTT) / (RTT + this.feedback));
		} else {
			this.rate = this.estimate;
		}
		this.loss = false;
		this.feedback = this.link.delayMs;
		this.observed = this.link.kbps;
	}

	protected step() {
		while (this.controls[0]?.at === this.now) {
			this.subscribed = this.controls.shift()?.subscribe ?? false;
			if (!this.subscribed) {
				this.generation++;
				for (const g of this.groups) this.discard(g);
				this.groups = [];
				this.repairs = [];
			}
		}
		if (!this.cubic && this.now % 500 === 0 && !this.feedback && this.observed > this.estimate) {
			this.estimate = Math.min(this.estimate * 2, this.observed);
		}
		if (this.cubic) this.rate = this.cubic.rate(this.now);
		else this.control();
		if (this.now % 1000 === 0) this.rung = fits(this.cubic ? this.rate : this.estimate);
		capture(this.now, this.rung, this.write);
		while (this.groups.length > 1) {
			const group = this.groups[this.groups.length - 1];
			if (!expiry(this.groups, group.sequence, this.now / 1000, this.maxAgeMs / 1000)) break;
			this.groups.pop();
			this.discard(group);
		}
		if (this.repairs.length) this.repairs = this.repairs.filter((s) => s.pending);
		this.send([this.opus, ...this.repairs, ...this.groups.map((g) => g.stream)], this.rate);
	}

	protected dropped() {
		this.cubic?.loss(this.now);
		this.loss = true;
	}

	override snapshot() {
		return {
			...super.snapshot(),
			resets: this.resets,
			subscribed: this.subscribed,
			transport: this.transport,
			maxAge: this.maxAge,
		};
	}
}
