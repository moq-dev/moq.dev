import { Lane, Stream } from "./engine";
import { capacity, type Path, RTT } from "./link";
import { capture, type Frame, fits, LADDER, OPUS_KBPS, videoKbps } from "./media";

interface Playout {
	frame: Frame;
	packets: Stream;
	ready: boolean;
	due: number;
}

// Independent SRTP datagrams. A loss only blocks frames that depend on it.
// A NACK can repair the frame until its playout deadline, then wait for a key.
export class WebRtcLane extends Lane {
	private pending: Playout[] = [];
	private lastDelay = 0;
	private stable = 0;
	private target = RTT * 2;
	private broken = false;
	private requestAt?: number;
	private plis = 0;
	private nacks = 0;
	private previousDue = { audio: 0, video: 0 };

	constructor(path: Path) {
		super(path, fits(capacity(path, 0)));
	}

	// GCC-like trend detector, one rung per feedback round on rising delay,
	// cautiously try a higher encoding after two clear GOPs.
	private control() {
		const delay = this.link.delayMs;
		const index = LADDER.indexOf(this.rung);
		if ((delay > this.lastDelay && delay >= RTT / 2) || this.loss) {
			this.rung = LADDER[Math.max(0, index - 1)];
			this.stable = 0;
		} else if (delay === 0) {
			this.stable += RTT;
			if (this.stable >= 2000) {
				this.rung = LADDER[Math.min(index + 1, LADDER.length - 1)];
				this.stable = 0;
			}
		} else this.stable = 0;
		this.lastDelay = delay;
		this.loss = false;
	}

	private loss = false;
	protected dropped() {
		this.nacks++;
		this.loss = true;
	}

	private write = (f: Frame) => {
		if (f.kind === "video" && this.requestAt !== undefined && this.now >= this.requestAt) {
			f.key = true;
			this.requestAt = undefined;
		}
		const due = Math.max(this.previousDue[f.kind], this.now + this.target);
		this.previousDue[f.kind] = due;
		const pending = { frame: f, packets: new Stream(), ready: false, due };
		pending.packets.write(f, () => {
			pending.ready = true;
			// NetEQ-style fast attack, slow release on observed transit time.
			// Allow a repair round plus the nominal one-way trip and serialization.
			const sample = Math.max(2 * RTT, this.now - f.at + RTT);
			this.target = Math.max(sample, this.target - 1);
		});
		this.pending.push(pending);
	};

	protected step() {
		if (this.now % RTT === 0) this.control();
		capture(this.now, this.rung, this.write);
		for (let i = 0; i < this.pending.length; ) {
			const p = this.pending[i];
			if (p.due > this.now) {
				i++;
				continue;
			}
			this.pending.splice(i, 1);
			if (p.frame.kind === "video") {
				if (!p.ready) {
					this.broken = true;
					if (this.requestAt === undefined) {
						this.plis++;
						this.requestAt = this.now + RTT;
					}
				} else if (p.frame.key) this.broken = false;
				if (this.broken) continue;
			}
			if (p.ready) this.play(p.frame);
		}
		this.send(
			this.pending.map((p) => p.packets),
			videoKbps[this.rung] + OPUS_KBPS,
		);
	}

	override snapshot() {
		return {
			...super.snapshot(),
			nacks: this.nacks,
			plis: this.plis,
			broken: this.broken,
			jitterBufferMs: this.target,
		};
	}
}
