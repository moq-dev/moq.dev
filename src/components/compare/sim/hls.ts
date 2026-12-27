import { Lane, Order, Stream } from "./engine";
import { capacity, type Path } from "./link";
import { AUDIO_FPS, type Frame, fits, frame, VIDEO_FPS } from "./media";
import { Cubic } from "./tcp";

const SEGMENT = 2000;

export class HlsLane extends Lane {
	readonly mode: "hls" | "ll-hls";
	private tcp = new Stream(new Order());
	private cubic: Cubic;
	private part: number;
	private requested = 0;
	private available = 0;
	private segmentBytes = 0;
	private downloadMs = 0;
	private buffered: Frame[] = [];
	private position = 0;
	private startedAt?: number;
	private rate = 1;

	constructor(path: Path, mode: "hls" | "ll-hls") {
		super(path, fits(capacity(path, 0)));
		this.mode = mode;
		this.cubic = new Cubic(this.link.kbps);
		this.part = mode === "hls" ? SEGMENT : 250;
	}

	protected dropped() {
		this.cubic.loss(this.now);
	}

	// Request only published media. Keep one response in flight and pin its
	// rendition across all parts of the CMAF segment, even across a step.
	private request() {
		const start = this.requested;
		const sent = this.now;
		this.requested += this.part;
		const frames: Frame[] = [];
		for (const kind of ["video", "audio"] as const) {
			const fps = kind === "video" ? VIDEO_FPS : AUDIO_FPS;
			for (let id = Math.ceil((start * fps) / 1000); id < (this.requested * fps) / 1000; id++) {
				const f = frame(kind, id, this.rung);
				this.segmentBytes += f.bytes;
				frames.push(f);
			}
		}
		frames.sort((a, b) => a.at - b.at);
		for (const f of frames)
			this.tcp.write(f, (arrived) => {
				if (arrived !== frames.at(-1)) return;
				this.buffered.push(...frames);
				this.available = this.requested;
				this.downloadMs += this.now - sent;
				if (this.available % SEGMENT === 0) {
					this.rung = fits((8 * this.segmentBytes) / this.downloadMs);
					this.downloadMs = this.segmentBytes = 0;
				}
			});
	}

	protected step() {
		if (this.available === this.requested && this.now >= this.requested + this.part) this.request();
		this.send([this.tcp], this.cubic.rate(this.now));
		if (this.position >= this.available) return;
		this.startedAt ??= this.now;
		// Catch up at most one part per segment while behind the startup edge.
		this.rate = this.now - this.position > this.startedAt ? 1 + 250 / SEGMENT : 1;
		while (this.buffered.length && this.buffered[0].at <= this.position) {
			const f = this.buffered.shift();
			if (f) this.play(f);
		}
		this.position = Math.min(this.available, this.position + this.rate);
	}

	override snapshot() {
		return {
			...super.snapshot(),
			mode: this.mode,
			driftMs: this.now - this.position,
			playbackRate: this.rate,
			downloadedMs: this.available,
		};
	}
}
