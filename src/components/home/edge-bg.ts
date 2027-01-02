// Interactive Global Edge / Anycast Constellation behind the Self-host or Managed slice.
// Move pointer to snap to the nearest online edge PoP with live simulated RTT and
// shortest-path cluster routing. Click anywhere to fire a global broadcast wave;
// click any PoP (or the button, from the keyboard) to simulate a region outage and live failover.
import { createCanvasLoop } from "@/components/home/canvas";
import { pointAlong } from "@/components/home/curve";
import { drawIcon, drawNodeSprite, loadIcon } from "@/components/home/icons";
import { bfsTreeEdges, bridgeRelays, pairKey, pointInPoly } from "@/components/home/relays";

const RELAY_ICON = "/drawn/icon-globe.svg";
const CLIENT_ICON = "/blog/open-for-business/viewers-1.svg";
const EMPTY_EDGE_SET = new Set<string>();

interface Pop {
	code: string;
	nx: number;
	ny: number;
	x: number;
	y: number;
	online: boolean;
	flash: number;
	links: number[];
}

interface Pulse {
	from: { x: number; y: number };
	to: { x: number; y: number };
	fromPop?: number;
	toPop?: number;
	t: number;
	speed: number;
	rgb: string;
	visited?: Set<number>;
}

interface Ring {
	x: number;
	y: number;
	r: number;
	maxR: number;
	a: number;
	rgb: string;
}

const POP_SPECS: Array<{ code: string; nx: number; ny: number }> = [
	{ code: "SJC", nx: 0.14, ny: 0.4 },
	{ code: "IAD", nx: 0.27, ny: 0.41 },
	{ code: "GRU", nx: 0.34, ny: 0.75 },
	{ code: "LHR", nx: 0.48, ny: 0.29 },
	{ code: "FRA", nx: 0.53, ny: 0.33 },
	{ code: "SIN", nx: 0.77, ny: 0.61 },
	{ code: "NRT", nx: 0.86, ny: 0.41 },
	{ code: "SYD", nx: 0.88, ny: 0.79 },
];

// The PoP the failover button takes down: well connected, and clear of the copy on desktop.
const FAILOVER_POP = POP_SPECS.findIndex((p) => p.code === "GRU");

const BACKBONE_INDICES: Array<[number, number]> = [
	[0, 1], // SJC - IAD
	[0, 2], // SJC - GRU
	[1, 2], // IAD - GRU
	[1, 3], // IAD - LHR
	[2, 3], // GRU - LHR
	[3, 4], // LHR - FRA
	[4, 5], // FRA - SIN
	[4, 6], // FRA - NRT
	[5, 6], // SIN - NRT
	[5, 7], // SIN - SYD
	[6, 7], // NRT - SYD
];

// Simplified landmass outlines in normalized [0..1, 0..1] map coordinates for the subtle dot matrix.
const CONTINENTS: Array<Array<[number, number]>> = [
	// North America
	[
		[0.06, 0.2],
		[0.22, 0.17],
		[0.33, 0.24],
		[0.31, 0.39],
		[0.24, 0.51],
		[0.19, 0.52],
		[0.14, 0.43],
		[0.09, 0.31],
	],
	// South America
	[
		[0.25, 0.55],
		[0.34, 0.58],
		[0.39, 0.68],
		[0.34, 0.85],
		[0.29, 0.9],
		[0.26, 0.75],
		[0.24, 0.62],
	],
	// Europe
	[
		[0.45, 0.22],
		[0.57, 0.19],
		[0.61, 0.31],
		[0.56, 0.39],
		[0.46, 0.38],
		[0.44, 0.3],
	],
	// Africa
	[
		[0.45, 0.42],
		[0.57, 0.42],
		[0.62, 0.53],
		[0.58, 0.76],
		[0.52, 0.82],
		[0.47, 0.67],
		[0.43, 0.52],
	],
	// Asia
	[
		[0.58, 0.2],
		[0.86, 0.22],
		[0.91, 0.36],
		[0.84, 0.53],
		[0.76, 0.62],
		[0.68, 0.52],
		[0.6, 0.43],
		[0.58, 0.32],
	],
	// Australia
	[
		[0.79, 0.69],
		[0.91, 0.69],
		[0.93, 0.81],
		[0.85, 0.85],
		[0.78, 0.78],
	],
];

function arcControl(a: { x: number; y: number }, b: { x: number; y: number }) {
	const mx = (a.x + b.x) / 2;
	const my = (a.y + b.y) / 2;
	const d = Math.hypot(b.x - a.x, b.y - a.y);
	return { x: mx, y: my - Math.min(54, d * 0.16) };
}

export function mount(root: HTMLElement) {
	const foundCanvas = root.querySelector<HTMLCanvasElement>("[data-edge-canvas]");
	if (!foundCanvas) throw new Error("edge background has no canvas");
	const canvas: HTMLCanvasElement = foundCanvas;
	const foundBackdrop = root.querySelector<HTMLCanvasElement>("[data-edge-backdrop]");
	if (!foundBackdrop) throw new Error("edge background has no backdrop canvas");
	const backdropCanvas: HTMLCanvasElement = foundBackdrop;
	const foundBackdropCtx = backdropCanvas.getContext("2d");
	if (!foundBackdropCtx) throw new Error("Could not acquire 2d edge backdrop context");
	const backdropCtx: CanvasRenderingContext2D = foundBackdropCtx;
	const surface = root.closest("section") ?? root;
	const canvasLoop = createCanvasLoop(surface, canvas, { step, render, resized, backdrop: backdropCanvas });
	const { ctx, toCanvas, isControl, repaint } = canvasLoop;
	const foundButton = root.querySelector<HTMLButtonElement>("button");
	if (!foundButton) throw new Error("edge background has no failover button");
	const failoverBtn: HTMLButtonElement = foundButton;

	let w = 0;
	let h = 0;
	let autoWaveIn = 1.2;

	const pops: Pop[] = POP_SPECS.map((spec) => ({
		...spec,
		x: 0,
		y: 0,
		online: true,
		flash: 0,
		links: [],
	}));

	let landDots: Array<{ x: number; y: number }> = [];
	let activeEdges: Array<[number, number]> = [];
	let pulses: Pulse[] = [];
	let rings: Ring[] = [];
	let topologyVersion = 0;
	let cachedTreeTopo = -1;
	let cachedTreePop = -1;
	let cachedTreeEdges: Set<string> = EMPTY_EDGE_SET;
	let backdropW = 0;
	let backdropH = 0;
	let backdropTopo = -1;
	let backdropHit = -2;

	function getTreeEdges(popIdx: number): Set<string> {
		if (popIdx < 0) return EMPTY_EDGE_SET;
		if (cachedTreeTopo === topologyVersion && cachedTreePop === popIdx) return cachedTreeEdges;
		cachedTreeTopo = topologyVersion;
		cachedTreePop = popIdx;
		cachedTreeEdges = bfsTreeEdges(pops, popIdx);
		return cachedTreeEdges;
	}

	function syncBackdrop(hitIdx: number) {
		if (!w || !h) return;
		if (backdropW === w && backdropH === h && backdropTopo === topologyVersion && backdropHit === hitIdx) return;
		if (backdropCanvas.width !== canvas.width || backdropCanvas.height !== canvas.height) {
			backdropCanvas.width = canvas.width;
			backdropCanvas.height = canvas.height;
		}
		backdropCtx.setTransform(ctx.getTransform());
		backdropCtx.clearRect(0, 0, w, h);

		// 1. Stylized world dot-matrix silhouette.
		backdropCtx.fillStyle = "rgba(148, 163, 184, 0.22)";
		for (const d of landDots) {
			backdropCtx.fillRect(d.x - 1, d.y - 1, 2.2, 2.2);
		}

		// 2. Global relay backbone arcs (only repainted on resize, failover, or nearest-PoP change).
		const treeEdges = getTreeEdges(hitIdx);
		for (const [ai, bi] of activeEdges) {
			const a = pops[ai];
			const b = pops[bi];
			const c = arcControl(a, b);
			const inTree = treeEdges.has(pairKey(ai, bi));
			backdropCtx.strokeStyle = inTree ? "rgba(74, 222, 128, 0.48)" : "rgba(100, 116, 139, 0.34)";
			backdropCtx.lineWidth = inTree ? 2 : 1.25;
			backdropCtx.beginPath();
			backdropCtx.moveTo(a.x, a.y);
			backdropCtx.quadraticCurveTo(c.x, c.y, b.x, b.y);
			backdropCtx.stroke();
		}

		backdropW = w;
		backdropH = h;
		backdropTopo = topologyVersion;
		backdropHit = hitIdx;
	}

	const pointer = { x: 0, y: 0, inside: false };
	let hoveredPop = -1;
	let pendingTap: { pointerId: number; x: number; y: number; popIdx: number; moved: boolean } | null = null;

	function isPulseValid(p: Pulse): boolean {
		if (p.fromPop !== undefined && !pops[p.fromPop]?.online) return false;
		if (p.toPop !== undefined && !pops[p.toPop]?.online) return false;
		if (p.fromPop !== undefined && p.toPop !== undefined) return pops[p.fromPop].links.includes(p.toPop);
		return true;
	}

	function rebuildLinks() {
		for (const p of pops) p.links = [];
		activeEdges = [];
		const edgeSet = new Set<string>();
		const add = (a: number, b: number) => {
			if (!pops[a].online || !pops[b].online) return;
			const key = pairKey(a, b);
			if (edgeSet.has(key)) return;
			edgeSet.add(key);
			pops[a].links.push(b);
			pops[b].links.push(a);
			activeEdges.push([a, b]);
		};
		for (const [a, b] of BACKBONE_INDICES) add(a, b);

		bridgeRelays(pops, add);
		topologyVersion++;
		pulses = pulses.filter(isPulseValid);
	}

	function nearestPop(x: number, y: number): { index: number; dist: number } | null {
		let best = -1;
		let bestD = Number.POSITIVE_INFINITY;
		for (let i = 0; i < pops.length; i++) {
			if (!pops[i].online) continue;
			const d = Math.hypot(pops[i].x - x, pops[i].y - y);
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		}
		return best === -1 ? null : { index: best, dist: bestD };
	}

	function pushRing(ring: Ring) {
		if (!canvasLoop.live) rings = [];
		else if (rings.length >= 48) rings.shift();
		rings.push(ring);
	}

	function broadcastFromPop(index: number, rgb = "74, 222, 128") {
		const p = pops[index];
		if (!p?.online) return;
		p.flash = 1;
		pushRing({ x: p.x, y: p.y, r: 5, maxR: 44, a: 0.9, rgb });
		if (!canvasLoop.live) {
			pulses = [];
			return;
		}
		const visited = new Set([index]);
		for (const nxt of p.links) {
			if (visited.has(nxt) || pulses.length >= 64) continue;
			visited.add(nxt);
			const target = pops[nxt];
			const len = Math.max(1, Math.hypot(target.x - p.x, target.y - p.y));
			pulses.push({ from: p, to: target, fromPop: index, toPop: nxt, t: 0, speed: 290 / len, rgb, visited });
		}
	}

	function broadcastFromPoint(x: number, y: number) {
		const hit = nearestPop(x, y);
		if (!hit) return;
		const target = pops[hit.index];
		const rgb = "74, 222, 128";
		pushRing({ x, y, r: 4, maxR: 32, a: 0.85, rgb });
		if (!canvasLoop.live) {
			pulses = [];
			target.flash = 1;
			return;
		}
		if (pulses.length >= 64) return;
		const len = Math.max(1, Math.hypot(target.x - x, target.y - y));
		pulses.push({
			from: { x, y },
			to: target,
			toPop: hit.index,
			t: 0,
			speed: 340 / len,
			rgb,
			visited: new Set([hit.index]),
		});
	}

	function step(dt: number) {
		for (const p of pops) p.flash = Math.max(0, p.flash - dt * 1.8);

		autoWaveIn -= dt;
		if (autoWaveIn <= 0) {
			autoWaveIn = 2.1 + Math.random() * 1.4;
			const online = pops.map((p, i) => (p.online ? i : -1)).filter((i) => i !== -1);
			if (online.length) {
				const origin = online[Math.floor(Math.random() * online.length)];
				broadcastFromPop(origin, Math.random() < 0.7 ? "74, 222, 128" : "125, 211, 252");
			}
		}

		const landed: Pulse[] = [];
		pulses = pulses.filter((p) => {
			if (!isPulseValid(p)) return false;
			p.t += p.speed * dt;
			if (p.t >= 1) {
				landed.push(p);
				return false;
			}
			return true;
		});

		for (const p of landed) {
			if (p.toPop === undefined || !p.visited) continue;
			const pop = pops[p.toPop];
			if (!pop?.online) continue;
			pop.flash = 1;
			pushRing({ x: pop.x, y: pop.y, r: 5, maxR: 34, a: 0.75, rgb: p.rgb });
			for (const nxt of pop.links) {
				if (p.visited.has(nxt) || pulses.length >= 64) continue;
				p.visited.add(nxt);
				const target = pops[nxt];
				const len = Math.max(1, Math.hypot(target.x - pop.x, target.y - pop.y));
				pulses.push({
					from: pop,
					to: target,
					fromPop: p.toPop,
					toPop: nxt,
					t: 0,
					speed: 290 / len,
					rgb: p.rgb,
					visited: p.visited,
				});
			}
		}

		rings = rings.filter((r) => {
			r.r += 72 * dt;
			r.a = Math.max(0, (1 - r.r / r.maxR) * 0.85);
			return r.r < r.maxR && r.a > 0.02;
		});
	}

	function render() {
		if (!w || !h) return;
		ctx.clearRect(0, 0, w, h);

		// Compute pointer's nearest edge & sync static backdrop (landDots + backbone arcs) when changed.
		const hit = pointer.inside ? nearestPop(pointer.x, pointer.y) : null;
		syncBackdrop(hit ? hit.index : -1);

		// 3. Live anycast arc from cursor to nearest online edge PoP.
		if (pointer.inside && hit) {
			const target = pops[hit.index];
			const c = arcControl(pointer, target);
			ctx.save();
			ctx.strokeStyle = "rgba(74, 222, 128, 0.75)";
			ctx.lineWidth = 1.8;
			ctx.setLineDash([4, 4]);
			ctx.beginPath();
			ctx.moveTo(pointer.x, pointer.y);
			ctx.quadraticCurveTo(c.x, c.y, target.x, target.y);
			ctx.stroke();
			ctx.restore();

			// Hand-drawn MoQ cat client marker + live RTT label.
			ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
			ctx.beginPath();
			ctx.arc(pointer.x, pointer.y, 12, 0, Math.PI * 2);
			ctx.fill();
			if (!drawIcon(ctx, CLIENT_ICON, pointer.x, pointer.y, 20, repaint)) {
				ctx.fillStyle = "#4ade80";
				ctx.beginPath();
				ctx.arc(pointer.x, pointer.y, 3.2, 0, Math.PI * 2);
				ctx.fill();
			}

			ctx.font = '500 10.5px "DM Mono", ui-monospace, monospace';
			ctx.fillStyle = "rgba(74, 222, 128, 0.92)";
			ctx.fillText(`→ ${target.code}`, pointer.x + 15, pointer.y - 10);
		}

		// 4. Traveling broadcast pulses.
		for (const p of pulses) {
			const c = arcControl(p.from, p.to);
			const at = pointAlong(p.from, p.to, c, p.t);
			const tail = pointAlong(p.from, p.to, c, Math.max(0, p.t - 0.16));
			const grad = ctx.createLinearGradient(tail.x, tail.y, at.x, at.y);
			grad.addColorStop(0, `rgba(${p.rgb}, 0)`);
			grad.addColorStop(1, `rgba(${p.rgb}, 0.95)`);
			ctx.strokeStyle = grad;
			ctx.lineWidth = 2.4;
			ctx.beginPath();
			ctx.moveTo(tail.x, tail.y);
			ctx.lineTo(at.x, at.y);
			ctx.stroke();

			ctx.fillStyle = `rgba(${p.rgb}, 1)`;
			ctx.beginPath();
			ctx.arc(at.x, at.y, 2.6, 0, Math.PI * 2);
			ctx.fill();
		}

		// 5. Shockwave rings.
		for (const r of rings) {
			ctx.strokeStyle = `rgba(${r.rgb}, ${r.a.toFixed(3)})`;
			ctx.lineWidth = 1.6;
			ctx.beginPath();
			ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
			ctx.stroke();
		}

		// 6. Edge PoP hand-drawn globes.
		ctx.font = '500 10.5px "DM Mono", ui-monospace, monospace';
		for (let i = 0; i < pops.length; i++) {
			const p = pops[i];
			const isNearest = hit?.index === i;
			const isHov = hoveredPop === i;
			const iconSize = isHov || isNearest ? 26 : 22;
			const padR = iconSize * 0.56 + 3;

			if (p.online && (p.flash > 0.05 || isNearest || isHov)) {
				ctx.fillStyle = `rgba(74, 222, 128, ${(isHov || isNearest ? 0.26 : 0.36 * p.flash).toFixed(3)})`;
				ctx.beginPath();
				ctx.arc(p.x, p.y, padR + 7, 0, Math.PI * 2);
				ctx.fill();
			}

			const popStroke = p.online
				? isNearest || isHov
					? "#4ade80"
					: "rgba(44, 58, 87, 0.95)"
				: "rgba(251, 113, 133, 0.85)";
			const popLineWidth = isNearest || isHov ? 1.8 : 1.3;
			if (
				!p.online ||
				!drawNodeSprite(
					ctx,
					RELAY_ICON,
					p.x,
					p.y,
					iconSize,
					padR,
					"rgba(15, 23, 42, 0.9)",
					popStroke,
					popLineWidth,
					repaint,
				)
			) {
				ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
				ctx.strokeStyle = popStroke;
				ctx.lineWidth = popLineWidth;
				if (!p.online) {
					ctx.save();
					ctx.setLineDash([2.5, 2.5]);
					ctx.beginPath();
					ctx.arc(p.x, p.y, padR, 0, Math.PI * 2);
					ctx.fill();
					ctx.stroke();
					ctx.restore();
				} else {
					ctx.beginPath();
					ctx.arc(p.x, p.y, padR, 0, Math.PI * 2);
					ctx.fill();
					ctx.stroke();
				}

				if (!p.online) {
					ctx.save();
					ctx.globalAlpha = 0.25;
				}
				if (!drawIcon(ctx, RELAY_ICON, p.x, p.y, iconSize, repaint)) {
					ctx.fillStyle = "#4ade80";
					ctx.beginPath();
					ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
					ctx.fill();
				}
				if (!p.online) ctx.restore();
			}

			if (!p.online) {
				ctx.strokeStyle = "rgba(251, 113, 133, 0.95)";
				ctx.lineWidth = 1.8;
				ctx.beginPath();
				ctx.moveTo(p.x - 6, p.y - 6);
				ctx.lineTo(p.x + 6, p.y + 6);
				ctx.moveTo(p.x + 6, p.y - 6);
				ctx.lineTo(p.x - 6, p.y + 6);
				ctx.stroke();
			}

			ctx.fillStyle = p.online
				? isNearest || isHov
					? "#eef2f8"
					: "rgba(196, 205, 220, 0.84)"
				: "rgba(251, 113, 133, 0.92)";
			ctx.fillText(p.online ? p.code : `${p.code} off`, p.x + padR + 5, p.y + 3.5);
		}
	}

	function resized(width: number, height: number) {
		w = width;
		h = height;
		const padX = Math.max(24, w * 0.05);
		const padY = 28;
		const mapW = w - padX * 2;
		const mapH = h - padY * 2;
		// PoPs never move, so center them on device pixels to keep their bitmaps sharp.
		const dpr = ctx.getTransform().a;
		for (const p of pops) {
			p.x = Math.round((padX + p.nx * mapW) * dpr) / dpr;
			p.y = Math.round((padY + p.ny * mapH) * dpr) / dpr;
		}
		rebuildLinks();

		// Pre-sample stylized land dots on resize.
		landDots = [];
		const stepPx = w < 640 ? 18 : 16;
		for (let x = padX; x <= w - padX; x += stepPx) {
			for (let y = padY; y <= h - padY; y += stepPx) {
				const nx = (x - padX) / mapW;
				const ny = (y - padY) / mapH;
				if (CONTINENTS.some((poly) => pointInPoly(nx, ny, poly))) {
					landDots.push({ x, y });
				}
			}
		}
		backdropW = 0;
	}

	function togglePop(index: number) {
		const pop = pops[index];
		if (pop.online && pops.filter((p) => p.online).length <= 1) {
			broadcastFromPop(index);
			return;
		}
		pop.online = !pop.online;
		rebuildLinks();
		if (pop.online) {
			broadcastFromPop(index);
		} else {
			pushRing({ x: pop.x, y: pop.y, r: 5, maxR: 46, a: 0.9, rgb: "251, 113, 133" });
			const backup = nearestPop(pop.x, pop.y);
			if (backup) broadcastFromPop(backup.index);
		}
		failoverBtn.setAttribute("aria-pressed", String(pops.some((p) => !p.online)));
	}

	failoverBtn.addEventListener("click", () => {
		const offline = pops.flatMap((p, i) => (p.online ? [] : [i]));
		for (const i of offline.length ? offline : [FAILOVER_POP]) togglePop(i);
		repaint();
	});

	function popAt(x: number, y: number) {
		for (let i = 0; i < pops.length; i++) {
			if (Math.hypot(pops[i].x - x, pops[i].y - y) < 22) return i;
		}
		return -1;
	}

	const isSelectableText = (target: EventTarget | null) =>
		target instanceof Element && Boolean(target.closest("h2, h3, p, li, span, code"));

	surface.addEventListener("pointermove", (e) => {
		const pt = toCanvas(e);
		pointer.x = pt.x;
		pointer.y = pt.y;
		pointer.inside = true;
		if (pendingTap && e.pointerId === pendingTap.pointerId) {
			if (Math.hypot(pt.x - pendingTap.x, pt.y - pendingTap.y) > 6) pendingTap.moved = true;
		}
		hoveredPop = isControl(e.target) || isSelectableText(e.target) ? -1 : popAt(pt.x, pt.y);
		surface.style.cursor = hoveredPop !== -1 ? "pointer" : "";
		repaint();
	});

	surface.addEventListener("pointerleave", () => {
		pointer.inside = false;
		hoveredPop = -1;
		pendingTap = null;
		surface.style.cursor = "";
		repaint();
	});

	surface.addEventListener("pointerdown", (e) => {
		if (e.button !== 0 || isControl(e.target) || isSelectableText(e.target)) return;
		const pt = toCanvas(e);
		// Wait for a confirmed tap (pointerup without drag/scroll) before changing topology.
		pendingTap = { pointerId: e.pointerId, x: pt.x, y: pt.y, popIdx: popAt(pt.x, pt.y), moved: false };
	});

	surface.addEventListener("pointerup", (e) => {
		if (!pendingTap || e.pointerId !== pendingTap.pointerId) return;
		const tap = pendingTap;
		pendingTap = null;
		if (tap.moved) return;

		if (tap.popIdx !== -1) {
			togglePop(tap.popIdx);
			repaint();
			return;
		}
		broadcastFromPoint(tap.x, tap.y);
		repaint();
	});

	surface.addEventListener("pointercancel", (e) => {
		if (pendingTap && e.pointerId === pendingTap.pointerId) pendingTap = null;
	});

	loadIcon(RELAY_ICON, repaint);
	loadIcon(CLIENT_ICON, repaint);
	canvasLoop.start();
}
