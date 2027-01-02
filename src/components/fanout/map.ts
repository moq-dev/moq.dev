// Full-bleed interactive hero relay mesh.
// Relays form a connected backbone; publishers and viewers attach to their
// nearest online edge relay. Traffic is typed (video frames, audio waveforms,
// data/control pulses) and fans out along shortest-path trees.
//
// Interactive:
// - Hover a node to inspect its live fan-out tree.
// - Click an endpoint to publish a live burst in the selected media kind.
// - Click empty space to spawn a new viewer that auto-connects to its nearest edge.
// - Click a relay to toggle it offline/online and watch endpoints fail over.
// - Drag any relay or endpoint to rewire the mesh in real time (not by touch, which scrolls the page).
import { createCanvasLoop } from "@/components/home/canvas";
import { pointAlong } from "@/components/home/curve";
import { drawIcon, drawNodeSprite, loadIcon } from "@/components/home/icons";
import { bfsTreeEdges, bridgeRelays, pairKey, shortestRelayPath } from "@/components/home/relays";

export type Kind = "video" | "audio" | "data";

const KINDS: Record<Kind, { rgb: string; hex: string }> = {
	video: { rgb: "74, 222, 128", hex: "#4ade80" },
	audio: { rgb: "125, 211, 252", hex: "#7dd3fc" },
	data: { rgb: "252, 211, 77", hex: "#fcd34d" },
};

const KIND_LIST: Kind[] = ["video", "audio", "data"];

const RELAY_NAMES = [
	"relay.sjc",
	"relay.iad",
	"relay.fra",
	"relay.nrt",
	"relay.lhr",
	"relay.sin",
	"relay.gru",
	"relay.ord",
	"relay.syd",
];

const RELAY_ICON = "/drawn/icon-globe.svg";

const FEATURED_ENDPOINTS: Array<{ label: string; icon: string; kind: Kind }> = [
	{ label: "cam-01", icon: "/icons/cards/snapshot.svg", kind: "video" },
	{ label: "moq-boy", icon: "/demo/moqboy.svg", kind: "data" },
	{ label: "fleet-sim", icon: "/icons/use-case/robotics.svg", kind: "video" },
	{ label: "voice-ai", icon: "/voice/ai.svg", kind: "audio" },
	{ label: "robot-07", icon: "/icons/use-case/robotics.svg", kind: "video" },
	{ label: "mic-04", icon: "/icons/cards/mic.svg", kind: "audio" },
	{ label: "obs-ingest", icon: "/icons/use-case/contribution.svg", kind: "video" },
	{ label: "browser-12", icon: "/icons/cards/window.svg", kind: "video" },
	{ label: "bunny-live", icon: "/demo/bunny.svg", kind: "video" },
	{ label: "hang-room", icon: "/icons/use-case/conferencing.svg", kind: "audio" },
	{ label: "gamepad-1", icon: "/icons/use-case/interactive.svg", kind: "data" },
	{ label: "hls-edge", icon: "/icons/cards/hls.svg", kind: "video" },
];

const PEER_ICONS = [
	"/blog/open-for-business/viewers-1.svg",
	"/voice/you.svg",
	"/icons/cards/window.svg",
	"/icons/cards/android.svg",
	"/icons/cards/apple.svg",
	"/icons/cards/linux.svg",
	"/icons/cards/mic.svg",
	"/icons/cards/snapshot.svg",
	"/icons/use-case/conferencing.svg",
];

const WORDS = ["subscribe", "announce", "keyframe", "steer", "gop", "ack", "sync", "join", "ping", "live"];

// Alpha samples every two device pixels from the center of a 2.6px stroke
// with shadowBlur=8, shadow alpha .65 and core alpha .72 at 2x.
const HALO = [0.226, 0.204, 0.149, 0.088, 0.04, 0.014, 0.004, 0];
const HALO_RADIUS = (HALO.length - 1) * 2;
const PAN = 26;
// Defensive bounds against unbounded user click-spam; steady-state traffic stays far below these.
const MAX_PACKETS = 320;
const MAX_RINGS = 48;
const MAX_USER_NODES = 14;
const FANOUT_SPEED = 245; // px/s
const TOPOLOGY_DRIFT_SQ = 4; // Recompute topology once any drifting node moves >= 2px.
const EMPTY_EDGE_SET = new Set<string>();

interface RelayNode {
	id: number;
	x: number;
	y: number;
	topoX: number;
	topoY: number;
	vx: number;
	vy: number;
	label: string;
	online: boolean;
	flash: number;
	flashRgb: string;
	links: number[];
}

interface EndpointNode {
	id: number;
	x: number;
	y: number;
	topoX: number;
	topoY: number;
	vx: number;
	vy: number;
	label: string | null;
	icon: string;
	kind: Kind;
	relay: number;
	birth: number;
	handoff: number;
	flash: number;
	flashRgb: string;
	user: boolean;
}

interface LinkHeat {
	heat: number;
	rgb: string;
}

interface Packet {
	kind: Kind;
	word: string | null;
	from: RelayNode | EndpointNode;
	to: RelayNode | EndpointNode;
	t: number;
	speed: number; // progress per second
	phase: number;
	big: number;
	linkKey?: string;
	// Pub/sub tree fanout
	burst?: Set<number>;
	depth?: number;
	// Point-to-point relay route
	path?: number[];
	hop?: number;
	destEndpoint?: number;
}

interface Ring {
	x: number;
	y: number;
	r: number;
	maxR: number;
	a: number;
	rgb: string;
	width: number;
}

type HitTarget = { type: "relay"; node: RelayNode } | { type: "endpoint"; node: EndpointNode };

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function bowControl(a: RelayNode, b: RelayNode) {
	const seed = Math.min(a.id, b.id) * 31 + Math.max(a.id, b.id);
	const mx = (a.x + b.x) / 2;
	const my = (a.y + b.y) / 2;
	const k = (((seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.14;
	return { x: mx - (b.y - a.y) * k, y: my + (b.x - a.x) * k };
}

function curveLength(a: { x: number; y: number }, b: { x: number; y: number }, via?: { x: number; y: number }) {
	if (!via) return Math.max(1, dist(a, b));
	return Math.max(1, (dist(a, via) + dist(via, b) + dist(a, b)) / 2);
}

export function mount(root: HTMLElement) {
	const foundCanvas = root.querySelector<HTMLCanvasElement>("[data-mesh-canvas]");
	if (!foundCanvas) throw new Error("fan-out mesh has no canvas");
	const canvas: HTMLCanvasElement = foundCanvas;
	const foundBackdrop = root.querySelector<HTMLCanvasElement>("[data-mesh-backdrop]");
	if (!foundBackdrop) throw new Error("fan-out mesh has no backdrop canvas");
	const backdropCanvas: HTMLCanvasElement = foundBackdrop;
	const foundBackdropCtx = backdropCanvas.getContext("2d");
	if (!foundBackdropCtx) throw new Error("Could not acquire 2d backdrop canvas context");
	const backdropCtx: CanvasRenderingContext2D = foundBackdropCtx;

	// Interactive surface is the enclosing hero section so clicks in whitespace work while links/text remain usable.
	const surface = root.closest("section") ?? root;
	const canvasLoop = createCanvasLoop(surface, canvas, { step, render, resized, backdrop: backdropCanvas });
	const { ctx, toCanvas, isControl, repaint } = canvasLoop;
	const kindButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-kind]"));
	const failoverBtn = root.querySelector<HTMLButtonElement>("[data-failover-btn]");

	let w = 0;
	let h = 0;
	let warmingUp = false;
	let nextEndpointId = 1;
	let activeKind: Kind = "video";

	let relays: RelayNode[] = [];
	let endpoints: EndpointNode[] = [];
	const endpointMap = new Map<number, EndpointNode>();
	let packets: Packet[] = [];
	let rings: Ring[] = [];
	const backbone = new Map<string, [RelayNode, RelayNode]>();
	const linkHeat = new Map<string, LinkHeat>();
	let topologyVersion = 0;
	let cachedPreviewTopo = -1;
	let cachedPreviewRelay = -1;
	let cachedPreviewEdges: Set<string> = EMPTY_EDGE_SET;

	let autoBurstIn = 0.6;
	let autoRouteIn = 0.35;

	// Pointer, hover, and drag state
	const pan = { x: 0, y: 0, tx: 0, ty: 0 };
	const finePointer = typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;
	let pointer = { x: 0, y: 0, inside: false, touch: false };
	let hovered: HitTarget | null = null;
	let dragging: {
		target: HitTarget;
		pointerId: number;
		startClientX: number;
		startClientY: number;
		moved: boolean;
	} | null = null;
	let pendingTap: {
		target: HitTarget | null;
		pointerId: number;
		clientX: number;
		clientY: number;
		moved: boolean;
	} | null = null;

	const relayById = (id: number) => relays[id];
	const endpointById = (id: number) => endpointMap.get(id);
	const simulating = () => canvasLoop.live || warmingUp;

	function getPreviewEdges(relayId: number): Set<string> {
		if (relayId < 0) return EMPTY_EDGE_SET;
		if (cachedPreviewTopo === topologyVersion && cachedPreviewRelay === relayId) {
			return cachedPreviewEdges;
		}
		cachedPreviewTopo = topologyVersion;
		cachedPreviewRelay = relayId;
		cachedPreviewEdges = bfsTreeEdges(relays, relayId);
		return cachedPreviewEdges;
	}

	function hasTopologyDrifted(): boolean {
		for (const r of relays) {
			const dx = r.x - r.topoX;
			const dy = r.y - r.topoY;
			if (dx * dx + dy * dy >= TOPOLOGY_DRIFT_SQ) return true;
		}
		for (const e of endpoints) {
			const dx = e.x - e.topoX;
			const dy = e.y - e.topoY;
			if (dx * dx + dy * dy >= TOPOLOGY_DRIFT_SQ) return true;
		}
		return false;
	}

	function updateFailover() {
		if (!failoverBtn) return;
		const hasOffline = relays.some((r) => !r.online);
		failoverBtn.setAttribute("aria-pressed", String(hasOffline));
		failoverBtn.dataset.active = hasOffline ? "true" : "false";
		failoverBtn.textContent = hasOffline ? "restore" : "failover";
	}

	function setActiveKind(kind: Kind, burst = false) {
		activeKind = kind;
		for (const btn of kindButtons) {
			const selected = btn.dataset.kind === kind;
			btn.setAttribute("aria-pressed", String(selected));
			btn.dataset.active = selected ? "true" : "false";
		}
		if (burst && endpoints.length) {
			// Pick a visible endpoint on the right half when available so the feedback is immediate.
			const right = endpoints.filter((e) => e.x > w * 0.42 && e.x < w - 50 && e.y > 40 && e.y < h - 60);
			const source = right.length ? pick(right) : pick(endpoints);
			publishFromEndpoint(source, kind, true);
			repaint();
		}
	}

	for (const btn of kindButtons) {
		btn.addEventListener("click", (e) => {
			e.stopPropagation();
			const k = btn.dataset.kind as Kind | undefined;
			if (k && k in KINDS) setActiveKind(k, true);
		});
	}
	failoverBtn?.addEventListener("click", (e) => {
		e.stopPropagation();
		const offline = relays.filter((r) => !r.online);
		if (offline.length > 0) {
			for (const r of offline) r.online = true;
			computeTopology();
			updateFailover();
			for (const r of offline) publishFromRelay(r, activeKind, true);
		} else if (relays.length > 1) {
			// Pick a prominent visible relay on the right half when available.
			const candidate = relays.find((r) => r.online && r.x > w * 0.48 && r.x < w - 60) ?? relays.find((r) => r.online);
			if (candidate) toggleRelay(candidate);
		}
		repaint();
	});
	setActiveKind("video", false);

	function nearestOnlineRelay(pt: { x: number; y: number }, excludeId = -1): RelayNode | null {
		let best: RelayNode | null = null;
		let bestD = Number.POSITIVE_INFINITY;
		for (const r of relays) {
			if (!r.online || r.id === excludeId) continue;
			const d = dist(pt, r);
			if (d < bestD) {
				bestD = d;
				best = r;
			}
		}
		return best;
	}

	function isPacketLinkValid({ from, to }: Packet): boolean {
		if ("online" in from) {
			if ("online" in to) return backbone.has(pairKey(from.id, to.id));
			return from.online && endpointById(to.id) === to && to.relay === from.id;
		}
		return "online" in to && to.online && endpointById(from.id) === from && from.relay === to.id;
	}

	function pruneInvalidPackets() {
		packets = packets.filter(isPacketLinkValid);
	}

	function computeTopology() {
		for (const r of relays) r.links = [];
		const online = relays.filter((r) => r.online);
		backbone.clear();

		const addEdge = (a: RelayNode, b: RelayNode) => {
			const k = pairKey(a.id, b.id);
			if (backbone.has(k)) return;
			backbone.set(k, [a, b]);
			a.links.push(b.id);
			b.links.push(a.id);
		};

		// Connect each online relay to its 2 nearest online relays plus close neighbors.
		const reach = Math.min(340, Math.max(210, w * 0.28));
		for (const a of online) {
			const sorted = online
				.filter((b) => b.id !== a.id)
				.map((b) => ({ b, d: dist(a, b) }))
				.sort((u, v) => u.d - v.d);
			for (let i = 0; i < sorted.length; i++) {
				if (i < 2 || (i < 4 && sorted[i].d < reach)) addEdge(a, sorted[i].b);
			}
		}

		bridgeRelays(relays, (a, b) => addEdge(relays[a], relays[b]));

		// Attach every endpoint to its nearest online relay; trigger handoff flash if changed.
		for (const e of endpoints) {
			const target = nearestOnlineRelay(e);
			if (!target) continue;
			if (e.relay !== -1 && e.relay !== target.id) {
				e.handoff = 1;
				e.flash = Math.max(e.flash, 0.75);
				e.flashRgb = KINDS[e.kind].rgb;
				target.flash = Math.max(target.flash, 0.65);
				target.flashRgb = KINDS[e.kind].rgb;
			}
			e.relay = target.id;
			e.topoX = e.x;
			e.topoY = e.y;
		}
		for (const r of relays) {
			r.topoX = r.x;
			r.topoY = r.y;
		}
		topologyVersion++;
		pruneInvalidPackets();
	}

	function seed() {
		relays = [];
		endpoints = [];
		endpointMap.clear();
		packets = [];
		rings = [];
		linkHeat.clear();
		nextEndpointId = 1;

		const relayCount = w < 640 ? 5 : w < 1024 ? 7 : 9;
		const cols = 3;
		const rows = Math.ceil(relayCount / cols);
		const padX = Math.max(88, w * 0.085);
		const padTop = 82;
		const padBottom = 114;

		// Stratified 3-row placement (staggered horizontally per row) so relays fill the middle-right cleanly
		// and never collide with the bottom HUD bar.
		for (let i = 0; i < relayCount; i++) {
			const col = i % cols;
			const row = Math.floor(i / cols);
			const cellW = (w - 2 * padX) / (cols - 1);
			const cellH = (h - padTop - padBottom) / Math.max(1, rows - 1);
			const stagger = row % 2 === 1 ? cellW * 0.14 : -cellW * 0.06;
			const baseX = padX + col * cellW + stagger;
			const baseY = rows === 1 ? h / 2 : padTop + row * cellH;
			const jitterX = (Math.random() - 0.5) * Math.min(72, cellW * 0.28);
			const jitterY = (Math.random() - 0.5) * Math.min(44, cellH * 0.34);
			const x = Math.min(w - padX, Math.max(padX, baseX + jitterX));
			const y = Math.min(h - padBottom, Math.max(padTop, baseY + jitterY));
			relays.push({
				id: i,
				x,
				y,
				topoX: x,
				topoY: y,
				vx: (Math.random() - 0.5) * 7,
				vy: (Math.random() - 0.5) * 7,
				label: RELAY_NAMES[i % RELAY_NAMES.length],
				online: true,
				flash: 0,
				flashRgb: KINDS.video.rgb,
				links: [],
			});
		}

		const endpointCount = Math.round(Math.min(26, Math.max(12, (w * h) / 36000)));
		for (let i = 0; i < endpointCount; i++) {
			// Bias ~62% of endpoints into the open right/outer hero area on wide screens.
			const preferRight = w >= 900 && i < Math.floor(endpointCount * 0.62);
			const x = preferRight ? w * (0.42 + Math.random() * 0.52) : padX * 0.65 + Math.random() * (w - padX * 1.3);
			const y = padTop * 0.85 + Math.random() * (h - padTop - padBottom * 0.75);
			const featured = i < FEATURED_ENDPOINTS.length ? FEATURED_ENDPOINTS[i] : null;
			const kind = featured ? featured.kind : KIND_LIST[i % KIND_LIST.length];
			const icon = featured ? featured.icon : PEER_ICONS[i % PEER_ICONS.length];
			const label = featured ? featured.label : null;
			const node: EndpointNode = {
				id: nextEndpointId++,
				x,
				y,
				topoX: x,
				topoY: y,
				vx: (Math.random() - 0.5) * 10,
				vy: (Math.random() - 0.5) * 10,
				label,
				icon,
				kind,
				relay: -1,
				birth: 1,
				handoff: 0,
				flash: 0,
				flashRgb: KINDS[kind].rgb,
				user: false,
			};
			endpoints.push(node);
			endpointMap.set(node.id, node);
		}

		computeTopology();
		updateFailover();
	}

	function heatLink(key: string, rgb: string, amount = 1) {
		const cur = linkHeat.get(key);
		if (cur) {
			cur.heat = Math.max(cur.heat, amount);
			cur.rgb = rgb;
		} else {
			linkHeat.set(key, { heat: amount, rgb });
		}
	}

	function spawnRing(x: number, y: number, rgb: string, maxR = 38, width = 1.8) {
		if (!simulating()) rings = [];
		else if (rings.length >= MAX_RINGS) rings.shift();
		rings.push({ x, y, r: 5, maxR, a: 0.9, rgb, width });
	}

	function sendPacket(spec: Omit<Packet, "t" | "speed" | "phase"> & { pace: number }) {
		if (!simulating() || packets.length >= MAX_PACKETS) return;
		const { pace, ...packet } = spec;
		const len = curveLength(packet.from, packet.to, packetControl(packet));
		packets.push({ ...packet, t: 0, speed: pace / len, phase: Math.random() * Math.PI * 2 });
	}

	function publishFromEndpoint(source: EndpointNode, kind: Kind, userTriggered = false) {
		const relay = relayById(source.relay);
		if (!relay?.online) return;
		const rgb = KINDS[kind].rgb;
		source.flash = 1;
		source.flashRgb = rgb;
		spawnRing(source.x, source.y, rgb, userTriggered ? 42 : 24, userTriggered ? 2.2 : 1.5);
		const word = kind === "data" ? pick(WORDS) : null;
		const pace = userTriggered ? FANOUT_SPEED * 1.15 : FANOUT_SPEED;
		sendPacket({
			kind,
			word,
			from: source,
			to: relay,
			pace,
			big: userTriggered ? 1.45 : 1.15,
			burst: new Set([relay.id]),
			depth: userTriggered ? 5 : 3,
		});
	}

	function publishFromRelay(relay: RelayNode, kind: Kind, userTriggered = false) {
		if (!relay.online) return;
		const rgb = KINDS[kind].rgb;
		relay.flash = 1;
		relay.flashRgb = rgb;
		spawnRing(relay.x, relay.y, rgb, userTriggered ? 48 : 34, userTriggered ? 2.2 : 1.6);
		const visited = new Set([relay.id]);
		const word = kind === "data" ? pick(WORDS) : null;
		fanoutFromRelay(relay, kind, word, visited, userTriggered ? 4 : 3, userTriggered ? 1.4 : 1.15);
	}

	function fanoutFromRelay(
		relay: RelayNode,
		kind: Kind,
		word: string | null,
		visited: Set<number>,
		depth: number,
		big: number,
	) {
		const rgb = KINDS[kind].rgb;
		let copies = 0;

		if (depth > 0) {
			for (const nextId of relay.links) {
				if (visited.has(nextId)) continue;
				const next = relayById(nextId);
				if (!next?.online) continue;
				visited.add(nextId);
				const key = pairKey(relay.id, nextId);
				heatLink(key, rgb, big > 1.25 ? 1 : 0.78);
				sendPacket({
					kind,
					word,
					from: relay,
					to: next,
					pace: FANOUT_SPEED * (big > 1.25 ? 1.1 : 1),
					big,
					linkKey: key,
					burst: visited,
					depth: depth - 1,
				});
				copies++;
			}
		}

		// Fan out to local subscribed endpoints attached to this relay.
		const local = endpoints.filter((e) => e.relay === relay.id && (e.kind === kind || big > 1.25));
		const maxLocal = big > 1.25 ? 5 : 3;
		for (let i = 0; i < Math.min(local.length, maxLocal); i++) {
			const e = local[i];
			sendPacket({
				kind,
				word: null,
				from: relay,
				to: e,
				pace: FANOUT_SPEED * 1.05,
				big: Math.max(1, big * 0.92),
			});
			copies++;
		}

		if (copies > 0) {
			spawnRing(relay.x, relay.y, rgb, big > 1.25 ? 44 : 30, big > 1.25 ? 2 : 1.4);
		}
	}

	function routePointToPoint() {
		const online = relays.filter((r) => r.online);
		if (online.length < 2 || endpoints.length < 2) return;
		const src = pick(endpoints);
		const dst = pick(endpoints);
		if (src.id === dst.id || src.relay === dst.relay) return;
		const path = shortestRelayPath(relays, src.relay, dst.relay);
		if (!path || path.length < 2) return;
		const firstRelay = relayById(path[0]);
		if (!firstRelay) return;
		const kind = src.kind;
		const word = kind === "data" && Math.random() < 0.45 ? pick(WORDS) : null;
		src.flash = 0.85;
		src.flashRgb = KINDS[kind].rgb;
		sendPacket({
			kind,
			word,
			from: src,
			to: firstRelay,
			pace: 175 + Math.random() * 85,
			big: 1,
			path,
			hop: 0,
			destEndpoint: dst.id,
		});
	}

	function arrive(p: Packet) {
		const rgb = KINDS[p.kind].rgb;
		if (!("online" in p.to)) {
			const e = p.to;
			e.flash = 1;
			e.flashRgb = rgb;
			if (p.big > 1.2) spawnRing(e.x, e.y, rgb, 22, 1.3);
			return;
		}
		const r = p.to;
		if (!r.online) return;
		r.flash = 1;
		r.flashRgb = rgb;

		if (p.path && p.hop !== undefined) {
			const nextHop = p.hop + 1;
			if (nextHop < p.path.length) {
				const next = relayById(p.path[nextHop]);
				if (!next?.online || !r.links.includes(next.id)) return;
				const key = pairKey(r.id, next.id);
				heatLink(key, rgb, 0.72);
				sendPacket({
					kind: p.kind,
					word: p.word,
					from: r,
					to: next,
					pace: 215,
					big: p.big,
					linkKey: key,
					path: p.path,
					hop: nextHop,
					destEndpoint: p.destEndpoint,
				});
				return;
			}
			if (p.destEndpoint !== undefined) {
				const dst = endpointById(p.destEndpoint);
				if (dst && dst.relay === r.id) {
					sendPacket({
						kind: p.kind,
						word: p.word,
						from: r,
						to: dst,
						pace: 215,
						big: p.big,
					});
				}
			}
			return;
		}

		if (p.burst && p.depth !== undefined) {
			fanoutFromRelay(r, p.kind, p.word, p.burst, p.depth, p.big);
		}
	}

	function toggleRelay(relay: RelayNode) {
		const onlineCount = relays.filter((r) => r.online).length;
		if (relay.online && onlineCount <= 1) {
			// Keep at least one relay alive; pulse it to signal it's the last edge.
			publishFromRelay(relay, activeKind, true);
			return;
		}
		relay.online = !relay.online;
		computeTopology();
		updateFailover();
		if (!relay.online) {
			spawnRing(relay.x, relay.y, "251, 113, 133", 56, 2.4);
			// Trigger a failover burst from a nearby surviving relay so routing recovery is obvious.
			const backup = nearestOnlineRelay(relay, relay.id);
			if (backup) publishFromRelay(backup, activeKind, true);
		} else {
			spawnRing(relay.x, relay.y, KINDS.video.rgb, 52, 2.2);
			publishFromRelay(relay, activeKind, true);
		}
	}

	function spawnUserEndpoint(x: number, y: number) {
		const userNodes = endpoints.filter((e) => e.user);
		if (userNodes.length >= MAX_USER_NODES) {
			const oldest = userNodes[0];
			const idx = endpoints.indexOf(oldest);
			if (idx !== -1) endpoints.splice(idx, 1);
			endpointMap.delete(oldest.id);
		}
		const nearest = nearestOnlineRelay({ x, y });
		const id = nextEndpointId++;
		const node: EndpointNode = {
			id,
			x,
			y,
			topoX: x,
			topoY: y,
			vx: (Math.random() - 0.5) * 9,
			vy: (Math.random() - 0.5) * 9,
			label: `peer-${id}`,
			icon: pick(PEER_ICONS),
			kind: activeKind,
			relay: nearest ? nearest.id : -1,
			birth: 0,
			handoff: 1,
			flash: 1,
			flashRgb: KINDS[activeKind].rgb,
			user: true,
		};
		endpoints.push(node);
		endpointMap.set(node.id, node);
		computeTopology();
		updateFailover();
		publishFromEndpoint(node, activeKind, true);
	}

	function hitTest(x: number, y: number): HitTarget | null {
		let best: HitTarget | null = null;
		let bestD = 30;
		for (const r of relays) {
			const d = Math.hypot(r.x - x, r.y - y);
			if (d < bestD) {
				bestD = d;
				best = { type: "relay", node: r };
			}
		}
		for (const e of endpoints) {
			const d = Math.hypot(e.x - x, e.y - y);
			if (d < Math.min(bestD, 24)) {
				bestD = d;
				best = { type: "endpoint", node: e };
			}
		}
		return best;
	}

	function step(dt: number) {
		// Smooth parallax pan.
		if (pan.x !== pan.tx || pan.y !== pan.ty) {
			const ease = Math.min(1, dt * 3.2);
			pan.x += (pan.tx - pan.x) * ease;
			pan.y += (pan.ty - pan.y) * ease;
			if (Math.abs(pan.tx - pan.x) < 0.05 && Math.abs(pan.ty - pan.y) < 0.05) {
				pan.x = pan.tx;
				pan.y = pan.ty;
			}
			const transform = `translate3d(${pan.x.toFixed(2)}px, ${pan.y.toFixed(2)}px, 0)`;
			canvas.style.transform = transform;
			backdropCanvas.style.transform = transform;
		}

		// Gentle drift + soft relay repulsion so hubs stay nicely spaced.
		const marginX = 76;
		const marginTop = 76;
		const marginBottom = 108;
		for (let i = 0; i < relays.length; i++) {
			const r = relays[i];
			const isDragged = dragging?.target.type === "relay" && dragging.target.node.id === r.id;
			if (!isDragged) {
				for (let j = i + 1; j < relays.length; j++) {
					const o = relays[j];
					const dx = r.x - o.x;
					const dy = r.y - o.y;
					const d = Math.hypot(dx, dy) || 1;
					const minGap = Math.min(170, w * 0.18);
					if (d < minGap) {
						const push = ((minGap - d) / minGap) * 18 * dt;
						const nx = dx / d;
						const ny = dy / d;
						r.vx += nx * push;
						r.vy += ny * push;
						o.vx -= nx * push;
						o.vy -= ny * push;
					}
				}
				const spd = Math.hypot(r.vx, r.vy);
				if (spd > 11) {
					r.vx = (r.vx / spd) * 11;
					r.vy = (r.vy / spd) * 11;
				}
				r.x += r.vx * dt;
				r.y += r.vy * dt;
				if (r.x < marginX || r.x > w - marginX) {
					r.vx *= -1;
					r.x = Math.min(w - marginX, Math.max(marginX, r.x));
				}
				if (r.y < marginTop || r.y > h - marginBottom) {
					r.vy *= -1;
					r.y = Math.min(h - marginBottom, Math.max(marginTop, r.y));
				}
			}
			r.flash = Math.max(0, r.flash - dt * 1.9);
		}

		for (let i = 0; i < endpoints.length; i++) {
			const e = endpoints[i];
			const isDragged = dragging?.target.type === "endpoint" && dragging.target.node.id === e.id;
			if (!isDragged) {
				// Gentle spacing so hand-drawn peer icons don't stack over each other or relays.
				for (let j = i + 1; j < endpoints.length; j++) {
					const o = endpoints[j];
					const dx = e.x - o.x;
					const dy = e.y - o.y;
					const d = Math.hypot(dx, dy) || 1;
					if (d < 54) {
						const push = ((54 - d) / 54) * 20 * dt;
						e.vx += (dx / d) * push;
						e.vy += (dy / d) * push;
						o.vx -= (dx / d) * push;
						o.vy -= (dy / d) * push;
					}
				}
				for (const r of relays) {
					const dx = e.x - r.x;
					const dy = e.y - r.y;
					const d = Math.hypot(dx, dy) || 1;
					if (d < 58) {
						const push = ((58 - d) / 58) * 26 * dt;
						e.vx += (dx / d) * push;
						e.vy += (dy / d) * push;
					}
				}
				const spd = Math.hypot(e.vx, e.vy);
				if (spd > 15) {
					e.vx = (e.vx / spd) * 15;
					e.vy = (e.vy / spd) * 15;
				}
				e.x += e.vx * dt;
				e.y += e.vy * dt;
				if (e.x < 44 || e.x > w - 44) {
					e.vx *= -1;
					e.x = Math.min(w - 44, Math.max(44, e.x));
				}
				if (e.y < 48 || e.y > h - 84) {
					e.vy *= -1;
					e.y = Math.min(h - 84, Math.max(48, e.y));
				}
			}
			e.birth = Math.min(1, e.birth + dt * 3.8);
			e.handoff = Math.max(0, e.handoff - dt * 1.6);
			e.flash = Math.max(0, e.flash - dt * 2.1);
		}

		if (hasTopologyDrifted()) computeTopology();

		for (const [k, v] of linkHeat) {
			v.heat = Math.max(0, v.heat - dt * 1.25);
			if (v.heat <= 0.01) linkHeat.delete(k);
		}

		// Scheduled ambient traffic.
		autoBurstIn -= dt;
		if (autoBurstIn <= 0 && endpoints.length) {
			autoBurstIn = 1.25 + Math.random() * 0.9;
			const src = pick(endpoints);
			publishFromEndpoint(src, src.kind, false);
		}
		autoRouteIn -= dt;
		if (autoRouteIn <= 0) {
			autoRouteIn = 0.35 + Math.random() * 0.45;
			routePointToPoint();
		}

		const arrived: Packet[] = [];
		packets = packets.filter((p) => {
			p.t += p.speed * dt;
			if (p.t >= 1) {
				arrived.push(p);
				return false;
			}
			return true;
		});
		for (const p of arrived) arrive(p);

		rings = rings.filter((r) => {
			r.r += 78 * dt;
			r.a = Math.max(0, (1 - r.r / r.maxR) * 0.85);
			return r.r < r.maxR && r.a > 0.02;
		});
	}

	// Use the link's original drawing direction even for a reverse hop. Read live
	// positions during repaint too, since a paused drag never advances step().
	function packetControl(p: Pick<Packet, "linkKey">) {
		if (!p.linkKey) return;
		const edge = backbone.get(p.linkKey);
		if (!edge) throw new Error("Packet has no backbone link");
		return bowControl(...edge);
	}

	function drawPacket(p: Packet) {
		const via = packetControl(p);
		const rgb = KINDS[p.kind].rgb;
		const at = pointAlong(p.from, p.to, via, p.t);
		const prev = pointAlong(p.from, p.to, via, Math.max(0, p.t - 0.03));
		const len = Math.hypot(at.x - prev.x, at.y - prev.y);
		const ux = len ? (at.x - prev.x) / len : 1;
		const uy = len ? (at.y - prev.y) / len : 0;
		const fullLen = curveLength(p.from, p.to, via);
		const distAlong = p.t * fullLen;

		if (p.kind === "audio") {
			// Tapered animated sine waveform trailing behind the packet head.
			ctx.beginPath();
			const waveLen = 22 * p.big;
			for (let i = 0; i <= waveLen && distAlong - i >= 0; i += 1.5) {
				const d = distAlong - i;
				const env = Math.sin((i / waveLen) * Math.PI) * Math.min(1, d / 12, (fullLen - d) / 12);
				const off = Math.sin(i * 0.65 + p.phase) * env * 4.2 * p.big;
				const px = at.x - ux * i - uy * off;
				const py = at.y - uy * i + ux * off;
				if (i === 0) ctx.moveTo(px, py);
				else ctx.lineTo(px, py);
			}
			ctx.strokeStyle = `rgba(${rgb}, 0.95)`;
			ctx.lineWidth = 1.65 * p.big;
			ctx.stroke();
			ctx.fillStyle = `rgba(${rgb}, 1)`;
			ctx.beginPath();
			ctx.arc(at.x, at.y, 2 * p.big, 0, Math.PI * 2);
			ctx.fill();
			return;
		}

		if (p.kind === "video") {
			// Fading train of rectangular video frames aligned to travel direction (direct rotated quads).
			const hw = 3 * p.big;
			const hh = 2.2 * p.big;
			const ax = ux * hw;
			const ay = uy * hw;
			const bx = -uy * hh;
			const by = ux * hh;
			for (let i = 0; i < 3 && distAlong - i * 8 >= 0; i++) {
				const fx = at.x - ux * i * 8;
				const fy = at.y - uy * i * 8;
				ctx.fillStyle = `rgba(${rgb}, ${0.95 - i * 0.28})`;
				ctx.beginPath();
				ctx.moveTo(fx - ax - bx, fy - ay - by);
				ctx.lineTo(fx + ax - bx, fy + ay - by);
				ctx.lineTo(fx + ax + bx, fy + ay + by);
				ctx.lineTo(fx - ax + bx, fy - ay + by);
				ctx.closePath();
				ctx.fill();
			}
			return;
		}

		// Data / control: glowing comet tail + crisp dot + optional protocol word.
		const tailT = Math.max(0, p.t - (p.big > 1.2 ? 0.26 : 0.14));
		const tailPt = pointAlong(p.from, p.to, via, tailT);
		const grad = ctx.createLinearGradient(tailPt.x, tailPt.y, at.x, at.y);
		grad.addColorStop(0, `rgba(${rgb}, 0)`);
		grad.addColorStop(1, `rgba(${rgb}, 0.95)`);
		ctx.strokeStyle = grad;
		ctx.lineWidth = 2.2 * p.big;
		ctx.beginPath();
		ctx.moveTo(tailPt.x, tailPt.y);
		ctx.lineTo(at.x, at.y);
		ctx.stroke();

		ctx.fillStyle = `rgba(${rgb}, 1)`;
		ctx.beginPath();
		ctx.arc(at.x, at.y, 2.3 * p.big, 0, Math.PI * 2);
		ctx.fill();

		if (p.word) {
			ctx.font = '500 10px "DM Mono", ui-monospace, monospace';
			ctx.fillStyle = `rgba(${rgb}, 0.9)`;
			ctx.fillText(p.word, at.x + 6, at.y - 5);
		}
	}

	function renderBackdrop() {
		if (!w || !h) return;
		backdropCanvas.width = canvas.width;
		backdropCanvas.height = canvas.height;
		backdropCtx.setTransform(ctx.getTransform());
		backdropCtx.clearRect(0, 0, w, h);

		// Subtle dot-grid texture baked into the parallax backdrop so the whole field has depth.
		const spacing = 36;
		backdropCtx.fillStyle = "rgba(148, 163, 184, 0.075)";
		for (let gx = spacing / 2; gx < w; gx += spacing) {
			for (let gy = spacing / 2; gy < h; gy += spacing) {
				backdropCtx.fillRect(gx, gy, 1.2, 1.2);
			}
		}

		// Soft atmospheric glow near the active right-side cluster.
		const aura = backdropCtx.createRadialGradient(w * 0.72, h * 0.48, 20, w * 0.72, h * 0.48, Math.max(w, h) * 0.55);
		aura.addColorStop(0, "rgba(34, 197, 94, 0.09)");
		aura.addColorStop(0.5, "rgba(56, 189, 248, 0.035)");
		aura.addColorStop(1, "rgba(15, 23, 42, 0)");
		backdropCtx.fillStyle = aura;
		backdropCtx.fillRect(0, 0, w, h);
	}

	function drawHalo(a: RelayNode, b: RelayNode, via: { x: number; y: number }, heat: LinkHeat, dpr: number) {
		// Fit a circle through both ends and the midpoint of this shallow bow.
		// A radial gradient across one wide stroke gives a continuous soft edge.
		const mx = (a.x + b.x) / 2;
		const my = (a.y + b.y) / 2;
		const sx = (via.x - mx) / 2;
		const sy = (via.y - my) / 2;
		const sag = Math.hypot(sx, sy);
		if (!sag) return;
		const radius = (dist(a, b) ** 2 / 4 + sag * sag) / (2 * sag);
		const cx = mx + sx * (1 - radius / sag);
		const cy = my + sy * (1 - radius / sag);
		const extent = HALO_RADIUS / dpr;
		const gradient = ctx.createRadialGradient(cx, cy, Math.max(0, radius - extent), cx, cy, radius + extent);
		const steps = HALO.length - 1;
		for (let i = -steps; i <= steps; i++) {
			const alpha = (HALO[Math.abs(i)] * heat.heat * dpr) / 2;
			gradient.addColorStop((i + steps) / (2 * steps), `rgba(${heat.rgb},${alpha})`);
		}
		ctx.strokeStyle = gradient;
		ctx.lineWidth = 2 * extent;
		ctx.stroke();
	}

	function render() {
		if (!w || !h) return;
		ctx.clearRect(0, 0, w, h);

		// Compute hovered shortest-path tree preview if hovering a node.
		const previewRelayId = hovered ? (hovered.type === "relay" ? hovered.node.id : hovered.node.relay) : -1;
		const previewRelayEdges = getPreviewEdges(previewRelayId);

		// 1. Endpoint access links.
		for (const e of endpoints) {
			const r = relayById(e.relay);
			if (!r) continue;
			const isHighlighted =
				(hovered?.type === "endpoint" && hovered.node.id === e.id) ||
				(hovered?.type === "relay" && hovered.node.id === r.id);
			const alpha = isHighlighted ? 0.55 : e.handoff > 0.05 ? 0.65 * e.handoff : 0.2;
			ctx.strokeStyle =
				isHighlighted || e.handoff > 0.05
					? `rgba(${KINDS[e.kind].rgb}, ${alpha})`
					: `rgba(148, 163, 184, ${alpha * e.birth})`;
			ctx.lineWidth = isHighlighted || e.handoff > 0.05 ? 1.6 : 1;
			ctx.beginPath();
			ctx.moveTo(e.x, e.y);
			ctx.lineTo(r.x, r.y);
			ctx.stroke();
		}

		const dpr = ctx.getTransform().a;
		// 2. Relay backbone links (curved) + live heat glow overlay.
		for (const [key, [a, b]] of backbone) {
			const via = bowControl(a, b);
			const inPreview = previewRelayEdges.has(key);

			ctx.strokeStyle = inPreview ? "rgba(74, 222, 128, 0.42)" : "rgba(100, 116, 139, 0.34)";
			ctx.lineWidth = inPreview ? 2.2 : 1.35;
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.quadraticCurveTo(via.x, via.y, b.x, b.y);
			ctx.stroke();

			const heat = linkHeat.get(key);
			if (heat && heat.heat > 0.02) {
				drawHalo(a, b, via, heat, dpr);
				ctx.strokeStyle = `rgba(${heat.rgb}, ${(heat.heat * 0.72).toFixed(3)})`;
				ctx.lineWidth = 2.6;
				ctx.stroke();
			}
		}

		// 3. Packets in flight.
		for (const p of packets) drawPacket(p);

		// 4. Shockwave rings.
		for (const r of rings) {
			ctx.strokeStyle = `rgba(${r.rgb}, ${r.a.toFixed(3)})`;
			ctx.lineWidth = r.width;
			ctx.beginPath();
			ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
			ctx.stroke();
		}

		// 5. Endpoint nodes (hand-drawn icons on subtle dark pads).
		ctx.font = '500 10.5px "DM Mono", ui-monospace, monospace';
		for (const e of endpoints) {
			const rgb = KINDS[e.kind].rgb;
			const isHov = hovered?.type === "endpoint" && hovered.node.id === e.id;
			const scale = 0.35 + 0.65 * e.birth;
			const iconSize = (e.label ? 24 : 19) * scale * (isHov ? 1.15 : 1);
			const padR = iconSize * 0.56 + 3;

			if (e.flash > 0.05 || isHov) {
				const glowR = padR + (isHov ? 7 : 6 * e.flash);
				ctx.fillStyle = `rgba(${e.flashRgb || rgb}, ${(isHov ? 0.26 : 0.34 * e.flash).toFixed(3)})`;
				ctx.beginPath();
				ctx.arc(e.x, e.y, glowR, 0, Math.PI * 2);
				ctx.fill();
			}

			const baseStroke = isHov ? `rgba(${rgb}, 0.92)` : `rgba(${rgb}, ${e.label ? 0.35 : 0.2})`;
			const strokeWidth = isHov ? 1.6 : 1;
			const flashing = !isHov && e.flash > 0.1;
			if (
				e.birth >= 1 &&
				drawNodeSprite(
					ctx,
					e.icon,
					e.x,
					e.y,
					iconSize,
					padR,
					"rgba(15, 23, 42, 0.86)",
					flashing ? "transparent" : baseStroke,
					strokeWidth,
					repaint,
				)
			) {
				if (flashing) {
					ctx.strokeStyle = `rgba(${e.flashRgb || rgb}, ${(0.25 + 0.65 * e.flash).toFixed(3)})`;
					ctx.lineWidth = strokeWidth;
					ctx.beginPath();
					ctx.arc(e.x, e.y, padR, 0, Math.PI * 2);
					ctx.stroke();
				}
			} else {
				const strokeStyle = isHov
					? baseStroke
					: e.flash > 0.1
						? `rgba(${e.flashRgb || rgb}, ${(0.25 + 0.65 * e.flash).toFixed(3)})`
						: baseStroke;
				// Dark slate pad so access links tuck cleanly behind the hand-drawn strokes.
				ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
				ctx.beginPath();
				ctx.arc(e.x, e.y, padR, 0, Math.PI * 2);
				ctx.fill();

				ctx.strokeStyle = strokeStyle;
				ctx.lineWidth = strokeWidth;
				ctx.beginPath();
				ctx.arc(e.x, e.y, padR, 0, Math.PI * 2);
				ctx.stroke();

				const drawn = drawIcon(ctx, e.icon, e.x, e.y, iconSize, repaint);
				if (!drawn) {
					ctx.fillStyle = `rgba(${rgb}, 0.85)`;
					ctx.beginPath();
					ctx.arc(e.x, e.y, 3.5, 0, Math.PI * 2);
					ctx.fill();
				}
			}

			if (e.label || isHov) {
				const text = e.label ?? `viewer-${e.id}`;
				const lx = e.x + padR + 5;
				ctx.fillStyle = isHov ? "rgba(238, 242, 248, 0.96)" : "rgba(148, 163, 184, 0.8)";
				ctx.fillText(text, lx, e.y + 3.5);
				if (isHov) {
					ctx.fillStyle = `rgba(${KINDS[activeKind].rgb}, 0.88)`;
					ctx.fillText("click to publish", lx, e.y + 15.5);
				}
			}
		}

		// 6. Relay hubs (hand-drawn globes drawn on top so they read as the backbone anchors).
		ctx.font = '500 11px "DM Mono", ui-monospace, monospace';
		for (const r of relays) {
			const isHov = hovered?.type === "relay" && hovered.node.id === r.id;
			const iconSize = isHov ? 32 : 28;
			const padR = iconSize * 0.56 + 4;

			if (r.online && (r.flash > 0.05 || isHov)) {
				ctx.fillStyle = `rgba(${r.flashRgb}, ${(isHov ? 0.24 : 0.36 * r.flash).toFixed(3)})`;
				ctx.beginPath();
				ctx.arc(r.x, r.y, padR + 8, 0, Math.PI * 2);
				ctx.fill();
			}

			const relayStroke = !r.online ? "rgba(251, 113, 133, 0.85)" : isHov ? "#4ade80" : "rgba(44, 58, 87, 0.95)";
			const relayLineWidth = isHov ? 2 : 1.5;
			if (
				!r.online ||
				!drawNodeSprite(
					ctx,
					RELAY_ICON,
					r.x,
					r.y,
					iconSize,
					padR,
					"rgba(15, 23, 42, 0.92)",
					relayStroke,
					relayLineWidth,
					repaint,
				)
			) {
				ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
				ctx.strokeStyle = relayStroke;
				ctx.lineWidth = relayLineWidth;
				if (!r.online) {
					ctx.save();
					ctx.setLineDash([3, 3]);
					ctx.beginPath();
					ctx.arc(r.x, r.y, padR, 0, Math.PI * 2);
					ctx.fill();
					ctx.stroke();
					ctx.restore();
				} else {
					ctx.beginPath();
					ctx.arc(r.x, r.y, padR, 0, Math.PI * 2);
					ctx.fill();
					ctx.stroke();
				}

				if (!r.online) {
					ctx.save();
					ctx.globalAlpha = 0.28;
				}
				const drawn = drawIcon(ctx, RELAY_ICON, r.x, r.y, iconSize, repaint);
				if (!drawn) {
					ctx.fillStyle = r.online ? "#4ade80" : "rgba(251, 113, 133, 0.8)";
					ctx.beginPath();
					ctx.arc(r.x, r.y, 4, 0, Math.PI * 2);
					ctx.fill();
				}
				if (!r.online) ctx.restore();
			}

			if (!r.online) {
				ctx.strokeStyle = "rgba(251, 113, 133, 0.95)";
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.moveTo(r.x - 8, r.y - 8);
				ctx.lineTo(r.x + 8, r.y + 8);
				ctx.moveTo(r.x + 8, r.y - 8);
				ctx.lineTo(r.x - 8, r.y + 8);
				ctx.stroke();
			}

			const lx = r.x + padR + 6;
			ctx.fillStyle = !r.online ? "rgba(251, 113, 133, 0.92)" : isHov ? "#eef2f8" : "rgba(203, 213, 225, 0.88)";
			ctx.fillText(r.online ? r.label : `${r.label} (offline)`, lx, r.y + 3.5);
			if (isHov) {
				ctx.font = '500 10px "DM Mono", ui-monospace, monospace';
				ctx.fillStyle = r.online ? "rgba(251, 113, 133, 0.9)" : "rgba(74, 222, 128, 0.92)";
				const hint = pointer.touch ? "click to fail over" : "click to fail over · drag";
				ctx.fillText(r.online ? hint : "click to restore", lx, r.y + 15.5);
				ctx.font = '500 11px "DM Mono", ui-monospace, monospace';
			}
		}

		// Subtle crosshair ring when hovering open canvas space (not over a node or button).
		if (pointer.inside && !hovered && !dragging && finePointer) {
			ctx.strokeStyle = `rgba(${KINDS[activeKind].rgb}, 0.22)`;
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.arc(pointer.x, pointer.y, 10, 0, Math.PI * 2);
			ctx.stroke();
		}
	}

	function resized(width: number, height: number) {
		const prevW = w;
		const prevH = h;
		w = width;
		h = height;

		if (prevW < 1 || Math.abs(prevW - w) > 140 || Math.abs(prevH - h) > 140) {
			hovered = null;
			pendingTap = null;
			if (dragging) {
				try {
					surface.releasePointerCapture(dragging.pointerId);
				} catch {
					// Ignore if not captured.
				}
				dragging = null;
				surface.style.cursor = "";
			}
			seed();
			// Warm up the simulation so even a paused/initial frame is mid-fanout.
			warmingUp = true;
			for (let i = 0; i < 90; i++) step(1 / 60);
			warmingUp = false;
		} else {
			const sx = w / prevW;
			const sy = h / prevH;
			for (const r of relays) {
				r.x *= sx;
				r.y *= sy;
			}
			for (const e of endpoints) {
				e.x *= sx;
				e.y *= sy;
			}
			computeTopology();
		}
		renderBackdrop();
	}

	function isSelectableText(target: EventTarget | null) {
		return target instanceof Element && Boolean(target.closest("h1, h2, h3, p, span, code, pre, li"));
	}

	surface.addEventListener("pointermove", (e) => {
		const pt = toCanvas(e);
		pointer = { x: pt.x, y: pt.y, inside: true, touch: e.pointerType === "touch" };

		if (finePointer && canvasLoop.live && !dragging) {
			const srect = surface.getBoundingClientRect();
			const nx = ((e.clientX - srect.left) / Math.max(1, srect.width)) * 2 - 1;
			const ny = ((e.clientY - srect.top) / Math.max(1, srect.height)) * 2 - 1;
			pan.tx = -Math.max(-1, Math.min(1, nx)) * PAN;
			pan.ty = -Math.max(-1, Math.min(1, ny)) * PAN;
		}

		if (pendingTap && e.pointerId === pendingTap.pointerId) {
			if (Math.hypot(e.clientX - pendingTap.clientX, e.clientY - pendingTap.clientY) > 6) pendingTap.moved = true;
		}

		if (dragging && e.pointerId === dragging.pointerId) {
			if (Math.hypot(e.clientX - dragging.startClientX, e.clientY - dragging.startClientY) > 5) dragging.moved = true;
			if (dragging.moved) {
				dragging.target.node.x = Math.min(w - 28, Math.max(28, pt.x));
				dragging.target.node.y = Math.min(h - 32, Math.max(28, pt.y));
				computeTopology();
				repaint();
			}
			return;
		}

		if (isControl(e.target) || isSelectableText(e.target)) {
			hovered = null;
			surface.style.cursor = "";
			return;
		}

		hovered = hitTest(pt.x, pt.y);
		surface.style.cursor = hovered ? "grab" : "";
		repaint();
	});

	surface.addEventListener("pointerleave", () => {
		pointer.inside = false;
		hovered = null;
		pendingTap = null;
		pan.tx = 0;
		pan.ty = 0;
		if (!dragging) surface.style.cursor = "";
		repaint();
	});

	surface.addEventListener("pointerdown", (e) => {
		if (e.button !== 0 || isControl(e.target) || isSelectableText(e.target)) return;
		const pt = toCanvas(e);
		const hit = hitTest(pt.x, pt.y);
		// The browser pans the page on a one-finger drag, so touch only ever taps a node.
		if (hit && e.pointerType !== "touch") {
			dragging = {
				target: hit,
				pointerId: e.pointerId,
				startClientX: e.clientX,
				startClientY: e.clientY,
				moved: false,
			};
			surface.style.cursor = "grabbing";
			e.preventDefault();
			try {
				surface.setPointerCapture(e.pointerId);
			} catch {
				// Synthetic or non-capturable pointer events can ignore capture.
			}
			return;
		}
		// Defer acting until a confirmed tap (pointerup without scroll/drag in viewport coordinates).
		pendingTap = { target: hit, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, moved: false };
	});

	function activate(target: HitTarget) {
		if (target.type === "relay") toggleRelay(target.node);
		else publishFromEndpoint(target.node, activeKind, true);
	}

	const finishDrag = (e: PointerEvent) => {
		if (pendingTap && e.pointerId === pendingTap.pointerId) {
			const tap = pendingTap;
			pendingTap = null;
			const moved = tap.moved || Math.hypot(e.clientX - tap.clientX, e.clientY - tap.clientY) > 6;
			if (!moved) {
				if (tap.target) activate(tap.target);
				else {
					const pt = toCanvas(e);
					spawnUserEndpoint(pt.x, pt.y);
				}
				repaint();
			}
			return;
		}
		if (!dragging || e.pointerId !== dragging.pointerId) return;
		const active = dragging;
		dragging = null;
		surface.style.cursor = hovered ? "grab" : "";
		try {
			surface.releasePointerCapture(e.pointerId);
		} catch {
			// Ignore if not captured.
		}
		if (!active.moved) {
			activate(active.target);
		} else if (active.target.type === "relay" && active.target.node.online) {
			publishFromRelay(active.target.node, activeKind, false);
		} else if (active.target.type === "endpoint") {
			publishFromEndpoint(active.target.node, activeKind, false);
		}
		repaint();
	};

	const cancelDrag = (e: PointerEvent) => {
		if (pendingTap && e.pointerId === pendingTap.pointerId) pendingTap = null;
		if (!dragging || e.pointerId !== dragging.pointerId) return;
		dragging = null;
		surface.style.cursor = hovered ? "grab" : "";
		try {
			surface.releasePointerCapture(e.pointerId);
		} catch {
			// Ignore if not captured.
		}
		repaint();
	};

	surface.addEventListener("pointerup", finishDrag);
	surface.addEventListener("pointercancel", cancelDrag);

	// Preload hand-drawn icons immediately so the first frame paints them cleanly.
	loadIcon(RELAY_ICON, repaint);
	for (const f of FEATURED_ENDPOINTS) loadIcon(f.icon, repaint);
	for (const src of PEER_ICONS) loadIcon(src, repaint);

	canvasLoop.start();
}
