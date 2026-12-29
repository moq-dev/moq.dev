// The drone's five tracks and how each one is drawn, on a WIDTH by HEIGHT picture scaled to fit.
import { createSignal } from "solid-js";
import {
	catOffset,
	DAY,
	daylight,
	GROUND_SPEED,
	GROUND_Y,
	groupAt,
	HEIGHT,
	isCat,
	MARKER,
	pose,
	telemetry as readings,
	terrain,
	timecode,
	WIDTH,
} from "./flight";

type Paint = (c: CanvasRenderingContext2D, t: number, color: string) => void;

export interface Track {
	name: string;
	color: string;
	kbps: number;
	groups: readonly number[]; // durations in milliseconds, repeating
	paint: Paint;
}

const TAU = 2 * Math.PI;
const FONT = "'JetBrains Mono', monospace";
const { abs, exp, floor, hypot, sin } = Math;
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(v, hi));
const wrap = (x: number, span: number) => ((x % span) + span) % span;
const mix = (a: readonly number[], b: readonly number[], k: number) =>
	`rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(" ")})`;
// A repeatable random number for a pair of integers.
const noise = (a: number, b: number) => {
	const x = sin(a * 12.9898 + b * 78.233) * 43758.5453;
	return x - floor(x);
};

interface Sprites {
	drone: HTMLImageElement;
	cat: HTMLCanvasElement;
	hotCat: HTMLCanvasElement; // as the thermal camera sees it
}

const CAT = { w: 28, h: 24.5 };
const [sprites, setSprites] = createSignal<Sprites>();
let loading = false;

// Loads the shared sprites once; every feed repaints when they land.
export async function load() {
	if (loading) return;
	loading = true;
	const image = async (src: string) => {
		const img = Object.assign(new Image(), { src });
		await img.decode();
		return img;
	};
	const [drone, svg] = await Promise.all([image("/huh/drone.webp"), image("/huh/cat-huh.svg")]);
	// Rasterized once: the traced SVG is far too detailed to redraw every frame.
	const raster = () => {
		const el = Object.assign(document.createElement("canvas"), { width: CAT.w * 8, height: CAT.h * 8 });
		const c = el.getContext("2d");
		if (!c) throw new Error("no 2d canvas context");
		c.drawImage(svg, 0, 0, el.width, el.height);
		return { el, c };
	};
	const cat = raster().el;
	const { el: hotCat, c } = raster();
	const glow = c.createRadialGradient(
		hotCat.width / 2,
		hotCat.height * 0.6,
		10,
		hotCat.width / 2,
		hotCat.height / 2,
		120,
	);
	glow.addColorStop(0, heat(1));
	glow.addColorStop(0.5, heat(0.88));
	glow.addColorStop(1, heat(0.62));
	c.globalCompositeOperation = "source-atop";
	c.globalAlpha = 0.8;
	c.fillStyle = glow;
	c.fillRect(0, 0, hotCat.width, hotCat.height);
	setSprites({ drone, cat, hotCat });
}

function ridge(c: CanvasRenderingContext2D, base: number, offset: number, at: (x: number) => number, fill: string) {
	c.fillStyle = fill;
	c.beginPath();
	c.moveTo(0, HEIGHT);
	for (let x = 0; x <= WIDTH; x += 4) c.lineTo(x, base - at(x + offset));
	c.lineTo(WIDTH, HEIGHT);
	c.fill();
}

// A chase view of the drone over its survey line, with the capture time burned in.
const camera: Paint = (c, t) => {
	const light = daylight(t);
	const horizon = 50;
	const sky = c.createLinearGradient(0, 0, 0, horizon);
	sky.addColorStop(0, mix([7, 16, 39], [18, 58, 86], light));
	sky.addColorStop(1, mix([25, 42, 69], [61, 127, 155], light));
	c.fillStyle = sky;
	c.fillRect(0, 0, WIDTH, HEIGHT);

	// The sun and moon ride opposite arcs, so even a slightly stale picture looks stale.
	const phase = (t / DAY) * TAU;
	const sunX = WIDTH * (0.5 + 0.42 * sin(phase));
	const arc = 24 * Math.cos(phase);
	const disc = (x: number, y: number, r: number, fill: string) => {
		c.fillStyle = fill;
		c.beginPath();
		c.arc(x, y, r, 0, TAU);
		c.fill();
	};
	c.globalAlpha = light;
	disc(sunX, 32 - arc, 6, "#ffe3a1");
	c.globalAlpha = 1 - light;
	disc(WIDTH - sunX, 32 + arc, 4.5, "#d8e5ff");
	for (let i = 0; i < 8; i++) c.fillRect((i * 47 + 13) % WIDTH, 7 + ((i * 19) % 27), 1, 1);

	c.globalAlpha = 0.25 + 0.75 * light;
	c.fillStyle = mix([73, 105, 145], [111, 167, 189], light);
	for (let i = 0; i < 3; i++) {
		const x = wrap(i * 74 - t * 5, WIDTH + 40) - 20;
		const y = 10 + i * 7;
		const s = 0.8 + 0.2 * i;
		c.beginPath();
		c.ellipse(x, y, 11 * s, 3.2 * s, 0, 0, TAU);
		c.ellipse(x - 4 * s, y - 2 * s, 5 * s, 3.5 * s, 0, 0, TAU);
		c.ellipse(x + 3 * s, y - 2.6 * s, 6 * s, 4.2 * s, 0, 0, TAU);
		c.fill();
	}
	c.globalAlpha = 1;

	const hills = (x: number) => 9 + 5 * sin(x * 0.045) + 3 * sin(x * 0.13 + 2);
	ridge(c, horizon, t * 6, hills, mix([19, 43, 65], [43, 94, 120], light));
	ridge(c, GROUND_Y, t * 18, terrain, mix([14, 33, 49], [29, 68, 89], light));
	c.fillStyle = mix([8, 20, 32], [21, 47, 66], light);
	c.fillRect(0, GROUND_Y, WIDTH, HEIGHT - GROUND_Y);

	const art = sprites();
	const shadow = (x: number, y: number, rx: number, ry: number) => {
		c.fillStyle = "#08131d66";
		c.beginPath();
		c.ellipse(x, y, rx, ry, 0, 0, TAU);
		c.fill();
	};

	const scroll = t * GROUND_SPEED;
	for (let i = floor(scroll / MARKER) - 1; i <= floor((scroll + WIDTH) / MARKER) + 1; i++) {
		const x = i * MARKER - scroll;
		if (isCat(i)) {
			shadow(x, GROUND_Y + 9, 11, 2);
			if (art) c.drawImage(art.cat, x - CAT.w / 2, GROUND_Y + 10 - CAT.h, CAT.w, CAT.h);
			continue;
		}
		c.fillStyle = "#0d2132";
		c.fillRect(x - 0.75, GROUND_Y - 1, 1.5, 12);
		c.fillStyle = (floor(t * 4) + i) % 4 === 0 ? "#ffc14a" : "#ff825f88";
		c.fillRect(x - 1.5, GROUND_Y - 2.5, 3, 2);
	}

	const p = pose(t);
	const w = 66 * p.scale;
	shadow(p.x, GROUND_Y + 9, 0.38 * w, 2.2 * p.scale);
	if (art) {
		const h = (w * art.drone.naturalHeight) / art.drone.naturalWidth;
		c.save();
		c.translate(p.x, p.y);
		c.rotate(p.vx * 0.004);
		c.drawImage(art.drone, -w / 2, -h / 2, w, h);
		c.restore();
	}

	c.fillStyle = "#08131dcc";
	c.fillRect(6, 6, 47, 13);
	disc(12, 12.5, 2.2, "#ff5f5f");
	c.fillStyle = "#f6fbff";
	c.font = `600 8px ${FONT}`;
	c.textAlign = "left";
	c.textBaseline = "middle";
	c.fillText(timecode(t), 17, 13);
};

// Ironbow false color, cold to hot.
const IRONBOW = [
	[0, 11, 4, 32],
	[0.25, 58, 15, 107],
	[0.45, 139, 26, 138],
	[0.6, 217, 54, 62],
	[0.75, 244, 123, 32],
	[0.9, 251, 211, 65],
	[1, 255, 251, 224],
] as const;

function heat(v: number) {
	const x = clamp(v);
	const i = Math.max(
		1,
		IRONBOW.findIndex(([at]) => at >= x),
	);
	const [a, ...lo] = IRONBOW[i - 1];
	const [b, ...hi] = IRONBOW[i];
	return mix(lo, hi, (x - a) / (b - a));
}

// Looking straight down in infrared: cool fields, a sun-warmed track with marker lamps, and one very warm cat.
const thermal: Paint = (c, t) => {
	const cell = 4;
	const scroll = t * GROUND_SPEED;
	for (let y = 0; y < HEIGHT; y += cell) {
		for (let x = 0; x < WIDTH; x += cell) {
			const at = scroll + x;
			const lamp = (at % MARKER) - MARKER / 2;
			let v = 0.22 + (terrain(at + y * 1.5) - 6) * 0.03 + 0.05 * noise(floor(at / cell), y);
			v += 0.16 * exp(-(((y - 58) / 7) ** 2));
			v += 0.5 * exp(-((lamp * lamp + (y - 58) ** 2) / 18));
			c.fillStyle = heat(v);
			c.fillRect(x, y, cell, cell);
		}
	}
	const x = WIDTH / 2 + catOffset(t);
	const art = sprites();
	if (art) c.drawImage(art.hotCat, x - CAT.w * 0.8, 44 - CAT.h * 0.8, CAT.w * 1.6, CAT.h * 1.6);

	// The spot meter in the middle of the picture.
	const spot = abs(catOffset(t)) < 14 ? 38.6 : 14 + 6 * noise(floor(scroll / MARKER), 1);
	c.fillStyle = "#f6fbffcc";
	for (const [dx, dy, w, h] of [
		[-7, -0.5, 4, 1],
		[3, -0.5, 4, 1],
		[-0.5, -7, 1, 4],
		[-0.5, 3, 1, 4],
	]) {
		c.fillRect(WIDTH / 2 + dx, HEIGHT / 2 + dy, w, h);
	}
	tag(c, `${spot.toFixed(1)}°C`);
};

// A reading in the top right corner.
function tag(c: CanvasRenderingContext2D, text: string) {
	c.fillStyle = "#08131dcc";
	c.fillRect(WIDTH - 45, 6, 39, 13);
	c.fillStyle = "#f6fbff";
	c.font = `600 8px ${FONT}`;
	c.textAlign = "right";
	c.textBaseline = "middle";
	c.fillText(text, WIDTH - 9, 13);
	c.textAlign = "left";
}

// The ground below as a swept point cloud, with the cat's ears poking up as it passes.
const lidar: Paint = (c, t, color) => {
	const sweep = (t * 70) % 160;
	const cat = catOffset(t);
	c.fillStyle = color;
	for (let x = -80; x <= 80; x += 3) {
		for (let z = -24; z <= 24; z += 4) {
			const r = hypot(x - cat, z * 1.1);
			const head = r < 11 ? 18 * Math.sqrt(1 - (r / 11) ** 2) : 0;
			const ear = abs(abs(x - cat) - 6) < 2.5 && abs(z) < 3 ? 9 : 0;
			const height = Math.max(terrain(t * GROUND_SPEED + x + 80 - z * 2), head ? head + ear : 0);
			const px = 80 + x * 0.88 - z * 0.55;
			c.globalAlpha = clamp(1 - ((160 + sweep - px) % 160) / 70, head ? 0.85 : 0.28);
			c.fillRect(px, 54 - x * 0.08 + z * 0.75 - height, 1.8, 1.8);
		}
	}
	c.globalAlpha = 1;
};

// An attitude indicator and readouts, all off the same flight.
const telemetry: Paint = (c, t, color) => {
	const now = readings(t);
	const [cx, cy, r] = [34, 40, 28];
	const pitch = clamp(now.pitch, -14, 14);
	c.save();
	c.beginPath();
	c.arc(cx, cy, r, 0, TAU);
	c.clip();
	c.translate(cx, cy);
	c.rotate((-now.bank * Math.PI) / 180);
	c.fillStyle = "#2f6f8f";
	c.fillRect(-40, -40, 80, 40 + pitch);
	c.fillStyle = "#6b4630";
	c.fillRect(-40, pitch, 80, 40);
	c.fillStyle = "#f6fbff";
	c.fillRect(-40, pitch - 0.6, 80, 1.2);
	c.globalAlpha = 0.6;
	for (const rung of [-12, -6, 6, 12]) {
		const w = rung % 12 ? 10 : 18;
		c.fillRect(-w / 2, pitch + rung - 0.4, w, 0.8);
	}
	c.restore();

	c.lineWidth = 2;
	c.strokeStyle = color;
	c.beginPath();
	c.arc(cx, cy, r, 0, TAU);
	c.stroke();
	c.strokeStyle = "#ffc14a";
	c.lineCap = "round";
	c.beginPath();
	for (const side of [-1, 1]) {
		c.moveTo(cx + side * 16, cy);
		c.lineTo(cx + side * 6, cy);
		c.lineTo(cx + side * 3, cy + 3);
	}
	c.stroke();

	c.font = `700 9px ${FONT}`;
	c.textBaseline = "middle";
	const rows = [
		["ALT", `${now.altitude.toFixed(1)} m`],
		["SPD", `${now.speed.toFixed(1)} m/s`],
		["BANK", `${now.bank >= 0 ? "+" : "−"}${abs(now.bank).toFixed(0)}°`],
	];
	for (const [i, [label, value]] of rows.entries()) {
		const y = 12 + i * 13;
		c.textAlign = "left";
		c.fillStyle = "#8c99b0";
		c.fillText(label, 72, y);
		c.textAlign = "right";
		c.fillStyle = color;
		c.fillText(value, 154, y);
	}
	c.textAlign = "left";

	// The last three seconds of altitude.
	c.beginPath();
	for (let k = 0; k <= 40; k++) {
		c.lineTo(72 + k * 2.05, 74 - (readings(t - 3 + k * 0.075).altitude - 14) * 1.1);
	}
	c.lineWidth = 1.4;
	c.strokeStyle = color;
	c.stroke();
	c.lineTo(154, 76);
	c.lineTo(72, 76);
	c.globalAlpha = 0.2;
	c.fillStyle = color;
	c.fill();
	c.globalAlpha = 1;
};

// A model on the drone's own GPU. It publishes one group per finding, so its groups vary in length.
const SCOUT_GROUPS = [1500, 3000, 1000, 2500, 2000];
const FINDINGS = ["all cold", "marker lamp", "warm gravel", "clear ahead", "nothing here", "no heat"];

const scout: Paint = (c, t, color) => {
	const { index, start } = groupAt(SCOUT_GROUPS, t * 1000);
	const finding = (back: number) => FINDINGS[wrap(index - back, FINDINGS.length)];
	const cat = abs(catOffset(t)) < 40;
	const typed = finding(0).slice(0, floor((t - start / 1000) * 18));
	const lines = cat ? ["CAT CAT CAT", "CAT CAT CAT", "CAT CAT CAT"] : [finding(2), finding(1), `> ${typed}_`];
	c.font = `700 12px ${FONT}`;
	c.textBaseline = "middle";
	c.textAlign = "left";
	for (const [i, text] of lines.entries()) {
		c.fillStyle = cat ? (i === 1 ? "#fff0a6" : color) : i === 2 ? color : "#8c99b0";
		c.fillText(text, 10, 17 + i * 23);
	}
	tag(c, `GPU ${cat ? 97 : 30 + floor(25 * noise(index, 3))}%`);
};

/** The drone's tracks, most urgent first: tiny and useless when late at the top, biggest at the bottom. */
export const TRACKS: readonly Track[] = [
	{ name: "telemetry", color: "#e2e8f0", kbps: 60, groups: [500], paint: telemetry },
	{ name: "scout", color: "#f472b6", kbps: 40, groups: SCOUT_GROUPS, paint: scout },
	{ name: "lidar", color: "#38bdf8", kbps: 1100, groups: [500], paint: lidar },
	{ name: "thermal", color: "#a78bfa", kbps: 800, groups: [1500], paint: thermal },
	{ name: "camera", color: "#22c55e", kbps: 4000, groups: [1000], paint: camera },
];

export function track(name: string): Track {
	const found = TRACKS.find((t) => t.name === name);
	if (!found) throw new Error(`no ${name} track`);
	return found;
}

/** A bitrate, precise enough that adding the smallest track shows. */
export const rate = (kbps: number) => (kbps >= 1000 ? `${(kbps / 1000).toFixed(2)} Mb/s` : `${Math.round(kbps)} kb/s`);
