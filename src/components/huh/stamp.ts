// Section 7's model: moq-lite-07 tracks that carry a Timescale and per-frame Timestamps, so a `Time` anchor names
// the same moment on every track even though their groups never line up.

export interface Track {
	name: string;
	timescale: number; // timestamp units per second, from TRACK_INFO
	group: number; // seconds per group: one keyframe each, so a decoder can start at any group
	kind: "video" | "audio";
}

// All three started at media time 0, so their group sequences have drifted far apart by now.
export const TRACKS: Track[] = [
	{ name: "video/480p", timescale: 90_000, group: 2, kind: "video" },
	{ name: "video/1080p", timescale: 1_000_000, group: 3, kind: "video" },
	{ name: "audio", timescale: 48_000, group: 1, kind: "audio" },
];

export interface Group {
	sequence: number;
	start: number; // timestamp of its first frame, in the track's timescale
	end: number; // where the next group starts, exclusive
}

// The group a `Time` anchor resolves to: the one containing `timestamp`, in the track's own units.
// Integer math, so a timestamp on a group boundary always lands in the group that starts there.
export function resolve(track: Track, timestamp: number): Group {
	if (!Number.isSafeInteger(timestamp) || timestamp < 0) throw new Error(`bad timestamp ${timestamp}`);
	const span = track.group * track.timescale;
	const sequence = Math.floor(timestamp / span);
	return { sequence, start: sequence * span, end: (sequence + 1) * span };
}

// A moment in seconds as a track's timestamp, as a subscriber would write it into a `Time` anchor.
export const stamp = (track: Track, seconds: number) => Math.round(seconds * track.timescale);
export const seconds = (track: Track, timestamp: number) => timestamp / track.timescale;

export interface Switch {
	from: Group; // the group the player leaves, still presenting until `at`
	to: Group; // the group the new rendition starts with, from its keyframe
	at: number; // the switch moment, in seconds
	decodeOnly: number; // seconds of `to` decoded before `at` but never shown
}

// An ABR switch at `at` seconds: subscribe to the new rendition with `Start = Time(at)`, decode from the keyframe
// of the group that contains it, and start presenting exactly at `at`, so the picture never jumps in time.
export function abr(from: Track, to: Track, at: number): Switch {
	const g = resolve(to, stamp(to, at));
	return { from: resolve(from, stamp(from, at)), to: g, at, decodeOnly: at - seconds(to, g.start) };
}
