// Section 4's model: one publisher's tracks, a few viewers pulling the ones they want, and what each hop carries.
import type { Track } from "./feeds";

export type Pulls = ReadonlySet<string>; // "viewer/track"

export const pull = (viewer: string, track: string) => `${viewer}/${track}`;

/** How many viewers pull `track`. */
export const copies = (pulls: Pulls, viewers: readonly string[], track: string) =>
	viewers.filter((v) => pulls.has(pull(v, track))).length;

/** What crosses the publisher's uplink: each wanted track once, however many viewers want it. */
export const uplink = (pulls: Pulls, viewers: readonly string[], tracks: readonly Track[]) =>
	tracks.reduce((n, t) => n + (copies(pulls, viewers, t.name) ? t.kbps : 0), 0);

/** What the relay sends out: a copy per viewer. */
export const downlink = (pulls: Pulls, viewers: readonly string[], tracks: readonly Track[]) =>
	tracks.reduce((n, t) => n + copies(pulls, viewers, t.name) * t.kbps, 0);

/** The drone's catalog.json, as hang (draft-lcurley-moq-hang) lays it out. */
export const CATALOG = {
	video: {
		renditions: {
			camera: { codec: "avc1.640028", codedWidth: 1920, codedHeight: 1080, container: { kind: "legacy" } },
			thermal: { codec: "avc1.64001e", codedWidth: 640, codedHeight: 512, container: { kind: "legacy" } },
		},
	},
	binary: { tracks: { lidar: { mode: "snapshot" } } },
	json: { tracks: { scout: { mode: "stream" }, telemetry: { mode: "snapshot" } } },
};

/** A stand-in for the opaque name moq-e2ee derives from a real one; it only has to look the part and stay stable. */
export function opaque(name: string): string {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	let h = 0x811c9dc5; // FNV-1a
	for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
	let out = "";
	for (let i = 0; i < 9; i++) {
		h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
		out += alphabet[h % 64];
	}
	return out;
}
