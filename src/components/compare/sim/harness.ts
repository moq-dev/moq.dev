import type { Hud } from "./engine";
import { HlsLane } from "./hls";
import { type Path, presets } from "./link";
import { MoqLane } from "./moq";
import { WebRtcLane } from "./webrtc";

export interface Settings extends Path {
	transport: "quic" | "qmux";
	maxAgeMs: 250 | 500 | 2000;
	hls: "ll-hls" | "hls";
}

export const defaults: Readonly<Settings> = Object.freeze({
	seed: 3,
	preset: "clean",
	queueDepth: 4,
	jitterMs: 0,
	capKbps: 8000,
	transport: "quic",
	maxAgeMs: 500,
	hls: "ll-hls",
});

function validate(s: Settings) {
	if (
		!Number.isInteger(s.seed) ||
		s.seed < 0 ||
		s.seed > 0xffff_ffff ||
		typeof s.preset !== "string" ||
		!Object.hasOwn(presets, s.preset) ||
		![1, 4, 16, 64].includes(s.queueDepth) ||
		![0, 30, 150].includes(s.jitterMs) ||
		!Number.isInteger(s.capKbps) ||
		s.capKbps < presets["deep-cellular"].low ||
		s.capKbps > presets.clean.high ||
		!["quic", "qmux"].includes(s.transport) ||
		![250, 500, 2000].includes(s.maxAgeMs) ||
		!["ll-hls", "hls"].includes(s.hls)
	)
		throw new RangeError("Invalid comparison settings");
	return Object.freeze(s);
}

// Only configuration is shareable. Never replay an untrusted duration from a URL.
export function encodeHash(settings: Settings) {
	const { preset, seed, queueDepth, jitterMs, capKbps, transport, maxAgeMs, hls } = validate({ ...settings });
	return `#sim=${preset},${seed},${queueDepth},${jitterMs},${capKbps},${transport},${maxAgeMs},${hls}`;
}

export function decodeHash(hash: string): Settings {
	const [preset, seed, depth, jitter, cap, transport, age, hls] = hash.slice(5).split(",", 8);
	const s = validate({
		preset,
		seed: Number(seed),
		queueDepth: Number(depth),
		jitterMs: Number(jitter),
		capKbps: Number(cap),
		transport,
		maxAgeMs: Number(age),
		hls,
	} as Settings);
	if (encodeHash(s) !== hash) throw new RangeError("Malformed comparison hash");
	return s;
}

// The live adapter owns its real timers. Give it the current absolute clock
// and visibility on every sample, including after a synchronous paused jump.
export interface LiveMoqLane {
	sample(nowMs: number, hidden: boolean): Promise<Hud>;
	setHidden?(hidden: boolean): void | Promise<void>;
}

export class Harness {
	readonly settings: Readonly<Settings>;
	readonly moq: MoqLane;
	readonly webrtc: WebRtcLane;
	readonly hls: HlsLane;
	private live?: LiveMoqLane;
	private hidden = false;
	private sampling = false;

	constructor(options: Partial<Settings> = {}) {
		const s = validate({ ...defaults, ...options });
		this.settings = s;
		this.moq = new MoqLane(s, s.transport, s.maxAgeMs);
		this.webrtc = new WebRtcLane(s);
		this.hls = new HlsLane(s, s.hls);
	}

	setHidden(hidden: boolean) {
		this.hidden = hidden;
		this.moq.setHidden(hidden);
		this.webrtc.setHidden(hidden);
		this.hls.setHidden(hidden);
		if (this.live) void this.live.setHidden?.(hidden);
	}

	advance(ms: number) {
		if (!Number.isSafeInteger(ms) || ms < 0) throw new RangeError("Expected whole milliseconds");
		for (let i = 0; i < ms; i++) {
			this.moq.tick();
			this.webrtc.tick();
			this.hls.tick();
		}
		return this.snapshot();
	}

	snapshot() {
		return {
			nowMs: this.moq.link.now,
			hidden: this.hidden,
			kbps: this.moq.link.kbps,
			moq: this.moq.snapshot(),
			webrtc: this.webrtc.snapshot(),
			hls: this.hls.snapshot(),
		};
	}

	attachLiveMoqLane(lane: LiveMoqLane) {
		if (this.live) throw new Error("Live lane already attached");
		this.live = lane;
		return () => {
			if (this.live === lane) this.live = undefined;
		};
	}

	async advanceLive(ms: number) {
		if (this.sampling) throw new Error("Live sample already in progress");
		const sync = this.advance(ms);
		const lane = this.live;
		if (!lane) return sync;
		this.sampling = true;
		try {
			const moq = await lane.sample(sync.nowMs, sync.hidden);
			if (this.live !== lane || this.moq.link.now !== sync.nowMs || this.hidden !== sync.hidden) return this.snapshot();
			return { ...sync, moq };
		} finally {
			this.sampling = false;
		}
	}
}
