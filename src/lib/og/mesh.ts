import { readFileSync } from "node:fs";
import { join } from "node:path";

function svgData(path: string): string {
	return `data:image/svg+xml;base64,${readFileSync(join("public", path)).toString("base64")}`;
}

// Deterministic hand-drawn relay mesh artwork for the site's default og:image,
// mirroring the live interactive hero mesh on moq.dev.
export function meshArt(): string {
	type Relay = { x: number; y: number; label: string; glow?: string; rings?: number[] };
	type Peer = { x: number; y: number; icon: string; kind: "video" | "audio" | "data"; label?: string; relay: number };

	const RGB = { video: "74, 222, 128", audio: "125, 211, 252", data: "252, 211, 77" } as const;
	const HEX = { video: "#4ade80", audio: "#7dd3fc", data: "#fcd34d" } as const;

	const relays: Relay[] = [
		{ x: 642, y: 122, label: "relay.iad" },
		{ x: 774, y: 344, label: "relay.lhr", glow: RGB.video, rings: [42, 62] },
		{ x: 1054, y: 178, label: "relay.fra", glow: RGB.audio, rings: [38] },
		{ x: 1034, y: 492, label: "relay.sin", glow: RGB.data, rings: [40] },
		{ x: 724, y: 586, label: "relay.ord" },
	];

	const backbone: Array<{ a: number; b: number; qx: number; qy: number; glow?: "video" | "audio" | "data" }> = [
		{ a: 0, b: 1, qx: 690, qy: 238, glow: "video" },
		{ a: 0, b: 2, qx: 860, qy: 120 },
		{ a: 1, b: 2, qx: 918, qy: 235, glow: "audio" },
		{ a: 1, b: 3, qx: 912, qy: 444, glow: "data" },
		{ a: 2, b: 3, qx: 1074, qy: 336, glow: "video" },
		{ a: 1, b: 4, qx: 730, qy: 468 },
		{ a: 4, b: 3, qx: 888, qy: 562, glow: "video" },
	];

	const peers: Peer[] = [
		{ x: 878, y: 84, icon: "icons/cards/snapshot.svg", kind: "video", label: "cam-01", relay: 0 },
		{ x: 938, y: 312, icon: "demo/moqboy.svg", kind: "data", label: "moq-boy", relay: 1 },
		{ x: 918, y: 582, icon: "icons/use-case/robotics.svg", kind: "video", label: "fleet-sim", relay: 3 },
		{ x: 1084, y: 342, icon: "voice/ai.svg", kind: "audio", label: "voice-ai", relay: 2 },
		{ x: 644, y: 470, icon: "icons/cards/mic.svg", kind: "audio", label: "mic-04", relay: 1 },
		{ x: 1122, y: 84, icon: "icons/cards/window.svg", kind: "video", relay: 2 },
		{ x: 1138, y: 586, icon: "blog/open-for-business/viewers-1.svg", kind: "video", relay: 3 },
		{ x: 804, y: 196, icon: "icons/use-case/robotics.svg", kind: "video", label: "robot-07", relay: 1 },
		{ x: 1022, y: 66, icon: "icons/use-case/contribution.svg", kind: "video", relay: 2 },
		{ x: 834, y: 480, icon: "icons/cards/linux.svg", kind: "audio", relay: 4 },
		{ x: 1140, y: 244, icon: "icons/cards/apple.svg", kind: "audio", relay: 2 },
		{ x: 992, y: 404, icon: "icons/use-case/conferencing.svg", kind: "audio", relay: 3 },
	];

	const quadPt = (ax: number, ay: number, qx: number, qy: number, bx: number, by: number, t: number) => {
		const u = 1 - t;
		return { x: u * u * ax + 2 * u * t * qx + t * t * bx, y: u * u * ay + 2 * u * t * qy + t * t * by };
	};

	const videoTrain = (ax: number, ay: number, qx: number, qy: number, bx: number, by: number, t: number) => {
		const at = quadPt(ax, ay, qx, qy, bx, by, t);
		const prev = quadPt(ax, ay, qx, qy, bx, by, Math.max(0, t - 0.04));
		const angle = (Math.atan2(at.y - prev.y, at.x - prev.x) * 180) / Math.PI;
		const len = Math.hypot(at.x - prev.x, at.y - prev.y) || 1;
		const ux = (at.x - prev.x) / len;
		const uy = (at.y - prev.y) / len;
		return [0, 1, 2]
			.map((i) => {
				const fx = at.x - ux * i * 11;
				const fy = at.y - uy * i * 11;
				return `<rect x="${(fx - 5).toFixed(1)}" y="${(fy - 3.6).toFixed(1)}" width="10" height="7.2" rx="1.5" fill="${HEX.video}" opacity="${(0.95 - i * 0.28).toFixed(2)}" transform="rotate(${angle.toFixed(1)} ${fx.toFixed(1)} ${fy.toFixed(1)})"/>`;
			})
			.join("");
	};

	const audioWave = (ax: number, ay: number, qx: number, qy: number, bx: number, by: number, t: number) => {
		const at = quadPt(ax, ay, qx, qy, bx, by, t);
		const prev = quadPt(ax, ay, qx, qy, bx, by, Math.max(0, t - 0.05));
		const len = Math.hypot(at.x - prev.x, at.y - prev.y) || 1;
		const ux = (at.x - prev.x) / len;
		const uy = (at.y - prev.y) / len;
		const pts: string[] = [];
		for (let i = 0; i <= 30; i += 2) {
			const off = Math.sin(i * 0.65) * Math.sin((i / 30) * Math.PI) * 5.8;
			const px = at.x - ux * i - uy * off;
			const py = at.y - uy * i + ux * off;
			pts.push(`${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`);
		}
		return `<path d="${pts.join(" ")}" fill="none" stroke="${HEX.audio}" stroke-width="2.2" stroke-linecap="round"/><circle cx="${at.x.toFixed(1)}" cy="${at.y.toFixed(1)}" r="3" fill="${HEX.audio}"/>`;
	};

	const dataComet = (
		ax: number,
		ay: number,
		qx: number,
		qy: number,
		bx: number,
		by: number,
		t: number,
		word: string,
	) => {
		const at = quadPt(ax, ay, qx, qy, bx, by, t);
		const tail = quadPt(ax, ay, qx, qy, bx, by, Math.max(0, t - 0.22));
		return `<line x1="${tail.x.toFixed(1)}" y1="${tail.y.toFixed(1)}" x2="${at.x.toFixed(1)}" y2="${at.y.toFixed(1)}" stroke="${HEX.data}" stroke-width="2.6" stroke-linecap="round" opacity="0.72"/><circle cx="${at.x.toFixed(1)}" cy="${at.y.toFixed(1)}" r="3.4" fill="${HEX.data}"/><text x="${(at.x + 8).toFixed(1)}" y="${(at.y - 7).toFixed(1)}" fill="${HEX.data}" font-family="'DM Mono', monospace" font-size="12" font-weight="500">${word}</text>`;
	};

	const accessSvg = peers
		.map((p) => {
			const r = relays[p.relay];
			return `<line x1="${p.x}" y1="${p.y}" x2="${r.x}" y2="${r.y}" stroke="rgba(${RGB[p.kind]},0.34)" stroke-width="1.4"/>`;
		})
		.join("");

	const backboneSvg = backbone
		.map((e) => {
			const a = relays[e.a];
			const b = relays[e.b];
			const d = `M${a.x},${a.y} Q${e.qx},${e.qy} ${b.x},${b.y}`;
			const glow = e.glow
				? `<path d="${d}" fill="none" stroke="rgba(${RGB[e.glow]},0.52)" stroke-width="3" filter="url(#og-glow)"/>`
				: "";
			return `<path d="${d}" fill="none" stroke="rgba(100,116,139,0.42)" stroke-width="1.6"/>${glow}`;
		})
		.join("");

	const packetsSvg = [
		videoTrain(relays[0].x, relays[0].y, 690, 238, relays[1].x, relays[1].y, 0.56),
		videoTrain(relays[2].x, relays[2].y, 1074, 336, relays[3].x, relays[3].y, 0.44),
		videoTrain(relays[4].x, relays[4].y, 888, 562, relays[3].x, relays[3].y, 0.62),
		audioWave(relays[1].x, relays[1].y, 918, 235, relays[2].x, relays[2].y, 0.58),
		audioWave(
			peers[4].x,
			peers[4].y,
			(peers[4].x + relays[1].x) / 2,
			(peers[4].y + relays[1].y) / 2,
			relays[1].x,
			relays[1].y,
			0.56,
		),
		dataComet(relays[1].x, relays[1].y, 912, 444, relays[3].x, relays[3].y, 0.54, "subscribe"),
		dataComet(
			peers[1].x,
			peers[1].y,
			(peers[1].x + relays[1].x) / 2,
			(peers[1].y + relays[1].y) / 2,
			relays[1].x,
			relays[1].y,
			0.48,
			"live",
		),
	].join("");

	const globeHref = svgData("drawn/icon-globe.svg");
	const peersSvg = peers
		.map((p) => {
			const size = p.label ? 30 : 24;
			const padR = size * 0.56 + 4;
			const href = svgData(p.icon);
			const label = p.label
				? `<text x="${(p.x + padR + 6).toFixed(1)}" y="${(p.y + 4).toFixed(1)}" fill="rgba(203,213,225,0.88)" font-family="'DM Mono', monospace" font-size="12" font-weight="500">${p.label}</text>`
				: "";
			return `<g><circle cx="${p.x}" cy="${p.y}" r="${padR.toFixed(1)}" fill="rgba(15,23,42,0.9)" stroke="rgba(${RGB[p.kind]},0.48)" stroke-width="1.3"/><image href="${href}" x="${(p.x - size / 2).toFixed(1)}" y="${(p.y - size / 2).toFixed(1)}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>${label}</g>`;
		})
		.join("");

	const relaysSvg = relays
		.map((r) => {
			const size = 36;
			const padR = 25;
			const rings = (r.rings ?? [])
				.map(
					(rad, idx) =>
						`<circle cx="${r.x}" cy="${r.y}" r="${rad}" fill="none" stroke="rgba(${r.glow ?? RGB.video},${idx === 0 ? 0.55 : 0.25})" stroke-width="${idx === 0 ? 2 : 1.4}"/>`,
				)
				.join("");
			const halo = r.glow ? `<circle cx="${r.x}" cy="${r.y}" r="${padR + 10}" fill="rgba(${r.glow},0.18)"/>` : "";
			return `<g>${rings}${halo}<circle cx="${r.x}" cy="${r.y}" r="${padR}" fill="rgba(15,23,42,0.94)" stroke="${r.glow ? `rgba(${r.glow},0.85)` : "rgba(44,58,87,0.95)"}" stroke-width="1.8"/><image href="${globeHref}" x="${r.x - size / 2}" y="${r.y - size / 2}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/><text x="${r.x + padR + 7}" y="${r.y + 4}" fill="rgba(226,232,240,0.94)" font-family="'DM Mono', monospace" font-size="12.5" font-weight="500">${r.label}</text></g>`;
		})
		.join("");

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" width="1200" height="675">
		<defs>
			<filter id="og-glow" x="-30%" y="-30%" width="160%" height="160%">
				<feGaussianBlur stdDeviation="4" result="b"/>
				<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
			</filter>
			<radialGradient id="og-aura" cx="76%" cy="46%" r="48%">
				<stop offset="0%" stop-color="rgba(34,197,94,0.16)"/>
				<stop offset="55%" stop-color="rgba(56,189,248,0.05)"/>
				<stop offset="100%" stop-color="rgba(15,23,42,0)"/>
			</radialGradient>
		</defs>
		<rect width="1200" height="675" fill="url(#og-aura)"/>
		${accessSvg}
		${backboneSvg}
		${packetsSvg}
		${peersSvg}
		${relaysSvg}
	</svg>`;
}
