export const VIDEO_FPS = 30;
export const AUDIO_FPS = 50;
export const OPUS_KBPS = 32;
export const LADDER = [180, 360, 720] as const;
export type Rung = (typeof LADDER)[number];
export const videoKbps = { 180: 220, 360: 800, 720: 3500 };

export function fits(kbps: number): Rung {
	return LADDER.findLast((rung) => videoKbps[rung] + OPUS_KBPS <= kbps) ?? 180;
}

export interface Frame {
	kind: "audio" | "video";
	id: number;
	at: number;
	bytes: number;
	key: boolean;
	rung: Rung;
}

// Match bench/cc-sim's simulcast workload (constant bitrate). Difference cumulative
// byte positions so even a 220 kbps GOP is exactly 27,500 bytes. All times are ms.
export function frame(kind: Frame["kind"], id: number, rung: Rung): Frame {
	const video = kind === "video";
	const fps = video ? VIDEO_FPS : AUDIO_FPS;
	const rate = ((video ? videoKbps[rung] : OPUS_KBPS) * 1000) / 8;
	return {
		kind,
		id,
		rung,
		key: video && id % VIDEO_FPS === 0,
		at: Math.ceil((id * 1000) / fps),
		bytes: Math.floor(((id + 1) * rate) / fps) - Math.floor((id * rate) / fps),
	};
}

export const videoId = (now: number) => Math.floor((now * VIDEO_FPS) / 1000);

// One shared source clock, including the first frame at t=0.
export function capture(now: number, rung: Rung, write: (f: Frame) => void) {
	if (now % (1000 / AUDIO_FPS) === 0) write(frame("audio", (now * AUDIO_FPS) / 1000, rung));
	if (videoId(now) !== videoId(now - 1)) write(frame("video", videoId(now), rung));
}
