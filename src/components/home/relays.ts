// The relay graph behind the hero and edge canvases, plus the land-mask geometry. Links index the full array and
// are two-way; one that names an offline or missing relay is ignored.
interface Node {
	online: boolean;
	links: number[];
}

interface Relay extends Node {
	x: number;
	y: number;
}

/** A key for the link between two relays, the same from either end. */
export const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

// Each online relay reachable from `start` mapped to the one before it on a shortest path, nearest first.
function search(relays: Node[], start: number): Map<number, number | undefined> {
	const previous = new Map<number, number | undefined>();
	if (!relays[start]?.online) return previous;
	previous.set(start, undefined);
	// A Map iterates entries added along the way, so it is its own queue.
	for (const at of previous.keys()) {
		for (const next of relays[at].links) {
			if (relays[next]?.online && !previous.has(next)) previous.set(next, at);
		}
	}
	return previous;
}

/** The relays on a path with the fewest hops, both ends included, or null when there is none. */
export function shortestRelayPath(relays: Node[], start: number, end: number): number[] | null {
	const previous = search(relays, start);
	if (!previous.has(end)) return null;
	const path: number[] = [];
	for (let at: number | undefined = end; at !== undefined; at = previous.get(at)) path.unshift(at);
	return path;
}

/** The links, as `pairKey`s, of a shortest-path tree from `start` to every relay it can reach. */
export function bfsTreeEdges(relays: Node[], start: number): Set<string> {
	const edges = new Set<string>();
	for (const [at, from] of search(relays, start)) {
		if (from !== undefined) edges.add(pairKey(from, at));
	}
	return edges;
}

/** Join each disconnected online component to the first one by the shortest available edge. */
export function bridgeRelays(relays: Relay[], connect: (a: number, b: number) => void) {
	const online = relays.map((relay, i) => (relay.online ? i : -1)).filter((i) => i !== -1);
	if (online.length < 2) return;

	const visited = new Set(search(relays, online[0]).keys());
	while (visited.size < online.length) {
		let closest: [number, number] | undefined;
		let distance = Number.POSITIVE_INFINITY;
		for (const a of online) {
			if (!visited.has(a)) continue;
			for (const b of online) {
				if (visited.has(b)) continue;
				const d = Math.hypot(relays[a].x - relays[b].x, relays[a].y - relays[b].y);
				if (d < distance) {
					distance = d;
					closest = [a, b];
				}
			}
		}
		if (!closest) throw new Error("No reachable online relay");
		connect(...closest);
		for (const i of search(relays, closest[1]).keys()) visited.add(i);
	}
}

/** Whether a polygon contains a point, its boundary included. */
export function pointInPoly(x: number, y: number, poly: Array<[number, number]>): boolean {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i];
		const [xj, yj] = poly[j];
		// Which side of the edge the point is on; zero is on its line.
		const side = (xj - xi) * (y - yi) - (yj - yi) * (x - xi);
		if (side === 0 && (x - xi) * (x - xj) <= 0 && (y - yi) * (y - yj) <= 0) return true;
		// Count the edges that a ray toward +x crosses.
		if (yi > y !== yj > y && side > 0 === yj > yi) inside = !inside;
	}
	return inside;
}
