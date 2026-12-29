// Section 6's routing model: a voice call over a mesh of regional relays, routed the way moq-lite ranks routes, and
// the same call through one central WebRTC SFU for comparison.
//
// moq-lite sums the cost each link declares along a route, prefers the lowest, and only then counts hops. Here every
// link has the same priority, which would come first, and costs its one-way latency in milliseconds.

export interface Node {
	id: string;
	relay: boolean; // only relays forward; a client is an endpoint, never a hop on someone else's path
}

export interface Link {
	a: string;
	b: string;
	ms: number; // one-way latency
	kind: "mesh" | "access";
}

export interface Route {
	path: string[]; // node ids, from the publisher to the subscriber
	ms: number; // its cost, and what the listener waits
}

export const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// The best route from `from` to every node it can reach, without the links in `cut`.
// Ranks by total cost, then by fewer hops, then by node order, so the result never depends on iteration order.
export function routes(
	nodes: readonly Node[],
	links: readonly Link[],
	from: string,
	cut: ReadonlySet<string> = new Set(),
): Map<string, Route> {
	const relay = new Map(nodes.map((n) => [n.id, n.relay]));
	if (!relay.has(from)) throw new Error(`unknown node ${from}`);
	const best = new Map<string, Route>([[from, { path: [from], ms: 0 }]]);
	const done = new Set<string>();
	for (;;) {
		let next: Route | undefined;
		for (const [id, r] of best) {
			if (!done.has(id) && (!next || better(r, next))) next = r;
		}
		if (!next) return best;
		const at = next.path[next.path.length - 1];
		done.add(at);
		if (at !== from && !relay.get(at)) continue;
		for (const l of links) {
			if (cut.has(key(l.a, l.b)) || (l.a !== at && l.b !== at)) continue;
			const to = l.a === at ? l.b : l.a;
			if (!relay.has(to)) throw new Error(`link to unknown node ${to}`);
			const r = { path: [...next.path, to], ms: next.ms + l.ms };
			const old = best.get(to);
			if (!done.has(to) && (!old || better(r, old))) best.set(to, r);
		}
	}
}

function better(a: Route, b: Route): boolean {
	if (a.ms !== b.ms) return a.ms < b.ms;
	if (a.path.length !== b.path.length) return a.path.length < b.path.length;
	return a.path.join() < b.path.join();
}

// How many copies of one broadcast cross each link, by link key.
export type Load = Map<string, number>;

export interface Call {
	routes: Map<string, Route | undefined>; // per listener, undefined when unreachable
	load: Load;
}

// moq-lite: each listener's relay subscribes along its best route, and a relay forwards one copy of a broadcast per
// link however many subscribers sit behind it, so the routes form one tree and every link on it carries one copy.
export function mesh(
	nodes: readonly Node[],
	links: readonly Link[],
	speaker: string,
	listeners: readonly string[],
	cut?: ReadonlySet<string>,
): Call {
	const best = routes(nodes, links, speaker, cut);
	const load: Load = new Map();
	const out = new Map<string, Route | undefined>();
	for (const l of listeners) {
		const r = best.get(l);
		out.set(l, r);
		if (r) for (const k of hops(r.path)) load.set(k, 1);
	}
	return { routes: out, load };
}

// A WebRTC SFU: every client connects straight to one server, so media goes up to it and back down again, over the
// fastest path the internet offers (the mesh's own links stand in for that). Each listener has its own connection,
// so a link carries one copy per listener behind it, plus the speaker's upload.
export function sfu(
	nodes: readonly Node[],
	links: readonly Link[],
	server: string,
	speaker: string,
	listeners: readonly string[],
	cut?: ReadonlySet<string>,
): Call {
	const fromServer = routes(nodes, links, server, cut);
	const up = fromServer.get(speaker);
	const load: Load = new Map();
	const add = (path: string[]) => {
		for (const k of hops(path)) load.set(k, (load.get(k) ?? 0) + 1);
	};
	const out = new Map<string, Route | undefined>();
	if (up) add(up.path);
	for (const l of listeners) {
		const down = fromServer.get(l);
		if (!up || !down) {
			out.set(l, undefined);
			continue;
		}
		add(down.path);
		const path = [...[...up.path].reverse(), ...down.path.slice(1)];
		out.set(l, { path, ms: up.ms + down.ms });
	}
	return { routes: out, load };
}

export function hops(path: readonly string[]): string[] {
	return path.slice(1).map((to, i) => key(path[i], to));
}

// The call the diagram draws: four regional relays meshed together and five people. Latencies are rough one-way
// figures. sfo–fra and nyc–tyo are direct but slower than going around, so the cheapest route is not the shortest.
const RELAYS = ["sfo", "nyc", "fra", "tyo"] as const;
export const PEOPLE = ["alice", "bob", "carol", "dai", "emi"] as const;
export const NODES: Node[] = [
	...RELAYS.map((id) => ({ id, relay: true })),
	...PEOPLE.map((id) => ({ id, relay: false })),
];
export const LINKS: Link[] = [
	{ a: "sfo", b: "nyc", ms: 32, kind: "mesh" },
	{ a: "nyc", b: "fra", ms: 40, kind: "mesh" },
	{ a: "sfo", b: "tyo", ms: 55, kind: "mesh" },
	{ a: "fra", b: "tyo", ms: 110, kind: "mesh" },
	{ a: "sfo", b: "fra", ms: 85, kind: "mesh" },
	{ a: "nyc", b: "tyo", ms: 95, kind: "mesh" },
	{ a: "alice", b: "sfo", ms: 5, kind: "access" },
	{ a: "bob", b: "nyc", ms: 5, kind: "access" },
	{ a: "carol", b: "fra", ms: 5, kind: "access" },
	{ a: "dai", b: "tyo", ms: 5, kind: "access" },
	{ a: "emi", b: "tyo", ms: 5, kind: "access" },
];
// Where a centralized SFU would sit.
export const SFU = "nyc";
