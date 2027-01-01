import { describe, expect, test } from "bun:test";
import { bfsTreeEdges, bridgeRelays, pairKey, pointInPoly, shortestRelayPath } from "./relays";

// A seeded generator, so a failure reproduces.
function seeded(seed: number) {
	let state = seed;
	return (n: number) => {
		state = (Math.imul(state, 1103515245) + 12345) >>> 0;
		return Math.floor((state / 2 ** 32) * n);
	};
}
type Random = ReturnType<typeof seeded>;

interface Relay {
	x: number;
	y: number;
	online: boolean;
	links: number[];
}

// Two-way links at a random density, from no links to a full mesh, including links to offline relays.
function graph(random: Random): Relay[] {
	const relays = Array.from({ length: 1 + random(9) }, () => ({
		x: random(1000),
		y: random(1000),
		online: random(4) > 0,
		links: [] as number[],
	}));
	const density = random(101);
	for (let a = 0; a < relays.length; a++) {
		for (let b = 0; b < a; b++) {
			if (random(100) < density) link(relays, a, b);
		}
	}
	return relays;
}

function link(relays: Relay[], a: number, b: number) {
	relays[a].links.push(b);
	relays[b].links.push(a);
}

// The fewest hops between every pair of online relays, by Floyd-Warshall over the links between them.
function hops(relays: Relay[]): number[][] {
	const d = relays.map((a, i) =>
		relays.map((b, j) => {
			if (!a.online || !b.online) return Number.POSITIVE_INFINITY;
			return i === j ? 0 : a.links.includes(j) ? 1 : Number.POSITIVE_INFINITY;
		}),
	);
	for (let k = 0; k < d.length; k++) {
		for (let i = 0; i < d.length; i++) {
			for (let j = 0; j < d.length; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
		}
	}
	return d;
}

const ends = (edge: string) => edge.split("-").map(Number);

describe("shortestRelayPath", () => {
	test("is as short as Floyd-Warshall's, over live links, or null exactly when unreachable", () => {
		const random = seeded(1);
		for (let round = 0; round < 500; round++) {
			const relays = graph(random);
			const oracle = hops(relays);
			for (let a = 0; a < relays.length; a++) {
				for (let b = 0; b < relays.length; b++) {
					const path = shortestRelayPath(relays, a, b);
					if (oracle[a][b] === Number.POSITIVE_INFINITY) {
						expect(path).toBeNull();
						continue;
					}
					if (!path) throw new Error(`no path from ${a} to ${b}`);
					expect([path[0], path.at(-1), path.length - 1]).toEqual([a, b, oracle[a][b]]);
					for (const at of path) expect(relays[at].online).toBe(true);
					for (let i = 1; i < path.length; i++) expect(relays[path[i - 1]].links).toContain(path[i]);
				}
			}
		}
	});

	test("has no path from or to a missing relay", () => {
		const relays = [{ online: true, links: [7] }];
		expect(shortestRelayPath(relays, -1, 0)).toBeNull();
		expect(shortestRelayPath(relays, 0, 7)).toBeNull();
	});
});

describe("bfsTreeEdges", () => {
	test("is a tree of live links whose depths match Floyd-Warshall's", () => {
		const random = seeded(2);
		for (let round = 0; round < 500; round++) {
			const relays = graph(random);
			const oracle = hops(relays);
			for (let start = 0; start < relays.length; start++) {
				const edges = [...bfsTreeEdges(relays, start)].map(ends);
				const reachable = oracle[start].filter((d) => d !== Number.POSITIVE_INFINITY).length;
				expect(edges.length).toBe(Math.max(0, reachable - 1));

				const tree = relays.map((relay) => ({ ...relay, links: [] as number[] }));
				for (const [a, b] of edges) {
					expect(relays[a].links).toContain(b);
					link(tree, a, b);
				}
				expect(hops(tree)[start]).toEqual(oracle[start]);
			}
		}
	});
});

describe("bridgeRelays", () => {
	// Kruskal's count and total length of the cheapest edges that join the online components.
	function kruskal(relays: Relay[]) {
		const group = relays.map((_, i) => i);
		const join = (a: number, b: number) => {
			const [from, to] = [group[a], group[b]];
			if (from === to) return false;
			for (let i = 0; i < group.length; i++) if (group[i] === from) group[i] = to;
			return true;
		};
		const pairs: Array<{ a: number; b: number; length: number }> = [];
		for (let a = 0; a < relays.length; a++) {
			for (let b = 0; b < a; b++) {
				if (!relays[a].online || !relays[b].online) continue;
				if (relays[a].links.includes(b)) join(a, b);
				pairs.push({ a, b, length: Math.hypot(relays[a].x - relays[b].x, relays[a].y - relays[b].y) });
			}
		}
		const added = pairs.sort((p, q) => p.length - q.length).filter(({ a, b }) => join(a, b));
		return { count: added.length, length: added.reduce((sum, p) => sum + p.length, 0) };
	}

	test("joins every online relay with the fewest and shortest online edges, through any failover", () => {
		const random = seeded(3);
		for (let round = 0; round < 1000; round++) {
			const relays = graph(random);
			// Take relays down and up again, leaving every link behind.
			for (let toggles = 0; toggles < 4; toggles++) {
				const want = kruskal(relays);
				const added: Array<[number, number]> = [];
				bridgeRelays(relays, (a, b) => added.push([a, b]));

				expect(added.length).toBe(want.count);
				let length = 0;
				for (const [a, b] of added) {
					expect(relays[a].online && relays[b].online).toBe(true);
					length += Math.hypot(relays[a].x - relays[b].x, relays[a].y - relays[b].y);
					link(relays, a, b);
				}
				expect(length).toBeCloseTo(want.length, 6);

				const online = relays.flatMap((relay, i) => (relay.online ? [i] : []));
				for (const a of online) {
					for (const b of online) expect(shortestRelayPath(relays, a, b)).not.toBeNull();
				}
				const down = relays[random(relays.length)];
				down.online = !down.online;
			}
		}
	});

	test("is not fooled by stale links to offline relays", () => {
		const relays = [
			{ x: 0, y: 0, online: true, links: [1, 2] },
			{ x: 1, y: 0, online: false, links: [0] },
			{ x: 2, y: 0, online: false, links: [0] },
			{ x: 3, y: 0, online: true, links: [] },
		];
		const added: string[] = [];
		bridgeRelays(relays, (a, b) => added.push(pairKey(a, b)));
		expect(added).toEqual(["0-3"]);
	});
});

describe("pointInPoly", () => {
	type Point = [number, number];
	const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const reversed = (poly: Point[]) => [...poly].reverse();

	test("matches the triangles that make up seeded convex and concave polygons, boundary included", () => {
		const random = seeded(4);
		const center: Point = [0, 0];
		const seen = { inside: 0, outside: 0, convex: 0, concave: 0 };
		for (let round = 0; round < 2000; round++) {
			// Spokes around a center it can see every corner from, on integers so the oracle is exact.
			const poly = Array.from({ length: 3 + random(6) }, (): Point => [random(17) - 8, random(17) - 8]).sort(
				(a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]),
			);
			const next = (i: number) => poly[(i + 1) % poly.length];
			if (!poly.every((p, i) => cross(center, p, next(i)) > 0)) continue;
			seen[poly.every((p, i) => cross(p, next(i), poly[(i + 2) % poly.length]) >= 0) ? "convex" : "concave"]++;

			for (let x = -9; x <= 9; x++) {
				for (let y = -9; y <= 9; y++) {
					const at: Point = [x, y];
					const want = poly.some(
						(p, i) => cross(center, p, at) >= 0 && cross(p, next(i), at) >= 0 && cross(next(i), center, at) >= 0,
					);
					seen[want ? "inside" : "outside"]++;
					if (pointInPoly(x, y, poly) !== want || pointInPoly(x, y, reversed(poly)) !== want) {
						throw new Error(`(${x}, ${y}) should be ${want ? "in" : "out of"} ${JSON.stringify(poly)}`);
					}
				}
			}
		}
		for (const count of Object.values(seen)) expect(count).toBeGreaterThan(50);
	});

	test("handles a U, whose corners share no viewpoint", () => {
		const poly: Point[] = [
			[0, 0],
			[6, 0],
			[6, 6],
			[4, 6],
			[4, 2],
			[2, 2],
			[2, 6],
			[0, 6],
		];
		for (let x = -1; x <= 7; x += 0.5) {
			for (let y = -1; y <= 7; y += 0.5) {
				const within = x >= 0 && x <= 6 && y >= 0 && y <= 6;
				expect(pointInPoly(x, y, poly), `${x},${y}`).toBe(within && !(x > 2 && x < 4 && y > 2));
			}
		}
	});
});
