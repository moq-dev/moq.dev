import { ImpairedLink, MTU, type Path, RTT } from "./link";
import { AUDIO_FPS, type Frame, type Rung, VIDEO_FPS, videoId } from "./media";

interface Packet {
	frame: Frame;
	bytes: number;
	received: () => void;
	repair?: boolean;
}

// Give each QUIC stream its own sequencer, or share one across all writes to TCP.
// Retries keep their original position. UDP bypasses this completely.
export class Order {
	private pending: { ready: boolean; read: () => void }[] = [];

	reserve(read: () => void) {
		const slot = { ready: false, read };
		this.pending.push(slot);
		return () => {
			slot.ready = true;
			while (this.pending[0]?.ready) this.pending.shift()?.read();
		};
	}
}

// Cancel by discarding the sender's queue. Datagrams already on the link still
// arrive, consume capacity and count toward hidden-tab traffic.
export class Stream {
	private unsent: Packet[] = [];
	private lost: { due: number; packet: Packet }[] = [];

	constructor(private order?: Order) {}

	write(frame: Frame, complete: (f: Frame) => void) {
		let remaining = frame.bytes;
		for (let left = remaining; left > 0; left -= MTU) {
			const bytes = Math.min(left, MTU);
			this.unsent.push({
				frame,
				bytes,
				received: () => {
					remaining -= bytes;
					if (!remaining) complete(frame);
				},
			});
		}
	}

	get pending() {
		return this.unsent.length + this.lost.length;
	}

	next(now: number) {
		if (this.lost.length && this.lost[0].due <= now) return this.lost.shift()?.packet;
		const packet = this.unsent.shift();
		if (packet && this.order) packet.received = this.order.reserve(packet.received);
		return packet;
	}

	retry(packet: Packet, now: number) {
		packet.repair = true;
		this.lost.push({ packet, due: now + RTT });
	}

	// TCP must fill holes in the byte sequence even after application cancellation.
	cancelWrites() {
		this.unsent = [];
	}
}

const WINDOW = 15_000;
interface Display {
	at: number;
	delay: number;
	skipped: number;
}
interface Gap {
	from: number;
	to?: number;
}

// A freeze starts after one missing display interval. Count each interruption
// once, clip its duration to the HUD window and exclude intentional pauses.
class Playback {
	last?: Frame;
	private lastAt?: number;
	private gaps: Gap[] = [];

	constructor(private fps: number) {}

	play(now: number, f: Frame) {
		this.pause(now);
		this.lastAt = now;
		this.last = f;
	}

	pause(now: number) {
		const last = this.gaps.at(-1);
		if (last && last.to === undefined) last.to = now;
		this.lastAt = undefined;
	}

	tick(now: number) {
		if (this.lastAt !== undefined && now > this.lastAt + Math.ceil(2000 / this.fps)) {
			this.gaps.push({ from: this.lastAt + Math.ceil(1000 / this.fps) });
			this.lastAt = undefined;
		}
		while (this.gaps.length && (this.gaps[0].to ?? now) <= now - WINDOW) this.gaps.shift();
	}

	get count() {
		return this.gaps.length;
	}
	stalled(now: number) {
		return this.gaps.reduce((sum, gap) => sum + (gap.to ?? now) - Math.max(now - WINDOW, gap.from), 0);
	}
}

export abstract class Lane {
	readonly link: ImpairedLink;
	protected rung: Rung;
	protected hidden = false;
	private budget = 0;
	private video = new Playback(VIDEO_FPS);
	private audio = new Playback(AUDIO_FPS);
	private shown: Display[] = [];
	private first?: number;
	private pauses: Gap[] = [];
	private rejoined?: number;
	private ttff?: number;
	private sent = 0;
	private drained = 0;
	private repairsSent = 0;

	constructor(path: Path, initial: Rung) {
		this.link = new ImpairedLink(path);
		this.rung = initial;
	}

	protected get now() {
		return this.link.now;
	}
	protected abstract step(): void;

	tick() {
		this.step();
		this.link.tick();
		this.video.tick(this.now);
		this.audio.tick(this.now);
		while (this.shown.length && this.shown[0].at <= this.now - WINDOW) this.shown.shift();
		while (this.pauses.length && (this.pauses[0].to ?? this.now) <= this.now - WINDOW) this.pauses.shift();
	}

	// A packet may use the next tick's credit. Cap idle credit at one MTU.
	protected send(streams: readonly Stream[], kbps: number) {
		this.budget = Math.min(MTU * 8, this.budget + kbps);
		for (const stream of streams) {
			while (this.budget > 0) {
				const packet = stream.next(this.now);
				if (!packet) break;
				this.budget -= packet.bytes * 8;
				const video = packet.frame.kind === "video";
				if (this.hidden && video) {
					if (packet.repair) this.repairsSent += packet.bytes;
					else this.sent += packet.bytes;
				}
				const ok = this.link.send({
					bytes: packet.bytes,
					arrive: () => {
						if (this.hidden && video) this.drained += packet.bytes;
						packet.received();
					},
				});
				if (!ok) {
					stream.retry(packet, this.now);
					this.dropped(packet.frame);
				}
			}
		}
	}

	protected dropped(_f: Frame) {}

	setHidden(hidden: boolean) {
		if (hidden === this.hidden) return;
		this.hidden = hidden;
		if (hidden) {
			this.sent = this.drained = this.repairsSent = 0;
			this.rejoined = this.ttff = undefined;
			this.video.pause(this.now);
			if (this.first !== undefined) this.pauses.push({ from: this.now });
		} else {
			const pause = this.pauses.at(-1);
			if (pause && pause.to === undefined) pause.to = this.now;
			this.rejoined = this.now;
		}
	}

	protected play = (f: Frame) => {
		if (f.kind === "audio") {
			if (f.id > (this.audio.last?.id ?? -1)) this.audio.play(this.now, f);
			return;
		}
		if (this.hidden || f.id <= (this.video.last?.id ?? -1)) return;
		const resume = this.rejoined !== undefined && this.ttff === undefined;
		if (resume && this.rejoined !== undefined) this.ttff = this.now - this.rejoined;
		const previous = this.video.last?.id ?? -1;
		this.first ??= this.now;
		this.shown.push({ at: this.now, delay: this.now - f.at, skipped: resume ? 0 : f.id - previous - 1 });
		this.video.play(this.now, f);
	};

	snapshot() {
		const now = this.now;
		const start = Math.max(now - WINDOW, this.first ?? now);
		const visible = now - start - this.pauses.reduce((sum, g) => sum + (g.to ?? now) - Math.max(g.from, start), 0);
		const samples = this.shown.map((s) => s.delay).sort((a, b) => a - b);
		const rendered = samples.length;
		// Only score decided frames through the displayed watermark. In-flight
		// media and initial buffering contribute latency, never fictional losses.
		const decided = this.shown.reduce((n, s) => n + s.skipped, rendered);
		const video = this.video.last;
		return {
			frameId: video?.id,
			frameDelta: video && videoId(now) - video.id,
			latencyMs: video && now - video.at,
			p95Ms: samples[Math.ceil(rendered * 0.95) - 1],
			rendered,
			decided,
			renderedPct: decided ? (rendered * 100) / decided : undefined,
			stallPct: visible ? (this.video.stalled(now) * 100) / visible : 0,
			freezes: this.video.count,
			audioStalls: this.audio.count,
			audioId: this.audio.last?.id,
			rung: this.rung,
			displayedRung: video?.rung,
			router: this.link.stats(),
			hiddenVideoSent: this.sent,
			hiddenVideoDrained: this.drained,
			hiddenVideoRetransmitted: this.repairsSent,
			rejoinMs: this.ttff,
		};
	}
}

export type Hud = ReturnType<Lane["snapshot"]>;
