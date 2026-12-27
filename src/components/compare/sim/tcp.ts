import { MTU, presets, RTT } from "./link";

// RFC 9438's cubic window curve expressed as a paced rate over the base
// RTT. One reduction per loss round. Peak sending rate is the clean path.
const BETA = 0.7;
const C = 0.4;
const packetKbps = (MTU * 8) / RTT;
export class Cubic {
	private peak: number;
	private epoch = 0;
	private k = 0;
	private lastLoss = -RTT;

	constructor(initialKbps: number) {
		this.peak = initialKbps / packetKbps;
	}

	rate(now: number) {
		const seconds = (now - this.epoch) / 1000;
		const packets = this.peak + C * (seconds - this.k) ** 3;
		return Math.min(presets.clean.high, packets * packetKbps);
	}

	loss(now: number) {
		if (now - this.lastLoss < RTT) return;
		this.lastLoss = now;
		this.peak = this.rate(now) / packetKbps;
		this.epoch = now;
		this.k = Math.cbrt((this.peak * (1 - BETA)) / C);
	}
}
