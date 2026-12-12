import { describe, expect, test } from "bun:test";
import {
	type Cost,
	key,
	LINKS,
	type Link,
	mesh,
	NODES,
	type Node,
	PEOPLE,
	type Route,
	routes,
	SFU,
	SHORTCUT,
	sfu,
} from "./route";

const others = (speaker: string) => PEOPLE.filter((p) => p !== speaker);
const path = (r: Route | undefined) => r?.path.join(" ");

// Every loop-free path a route may take, ranked by the same rule, as an oracle for the search.
function brute(nodes: readonly Node[], links: readonly Link[], from: string, to: string, cost: Cost, cut: Set<string>) {
	const relay = new Map(nodes.map((n) => [n.id, n.relay]));
	let best: Route | undefined;
	const walk = (r: Route) => {
		const at = r.path[r.path.length - 1];
		if (at === to) {
			const rank = (x: Route) => [x.cost, x.path.length, x.path.join()] as const;
			const [a, b] = [rank(r), best && rank(best)];
			if (!b || a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) best = r;
			return;
		}
		if (at !== from && !relay.get(at)) return;
		for (const l of links) {
			if (cut.has(key(l.a, l.b)) || (l.a !== at && l.b !== at)) continue;
			const next = l.a === at ? l.b : l.a;
			if (r.path.includes(next)) continue;
			walk({ path: [...r.path, next], cost: r.cost + (cost === "hops" ? 1 : l.ms), ms: r.ms + l.ms });
		}
	};
	walk({ path: [from], cost: 0, ms: 0 });
	return best;
}

describe("routes", () => {
	test("ranks total cost before hop count", () => {
		const latency = routes(NODES, LINKS, "alice", "latency");
		expect(path(latency.get("carol"))).toBe("alice sfo nyc fra carol");
		expect(latency.get("carol")?.ms).toBe(82);

		const hops = routes(NODES, LINKS, "alice", "hops");
		expect(path(hops.get("carol"))).toBe("alice sfo fra carol");
		expect(hops.get("carol")?.ms).toBe(95);
	});

	test("never forwards through a client", () => {
		// With the shortcut, dai could reach emi's side only through emi itself, which isn't a relay.
		const r = routes(NODES, [...LINKS, SHORTCUT], "alice", "latency");
		for (const route of r.values()) {
			for (const hop of route.path.slice(1, -1)) expect(NODES.find((n) => n.id === hop)?.relay).toBe(true);
		}
	});

	test("matches an exhaustive search under every single and double link cut", () => {
		const links = [...LINKS, SHORTCUT];
		const keys = links.map((l) => key(l.a, l.b));
		const cuts = [new Set<string>(), ...keys.map((k) => new Set([k]))];
		for (const a of keys) for (const b of keys) if (a < b) cuts.push(new Set([a, b]));
		for (const cost of ["latency", "hops"] as const) {
			for (const cut of cuts) {
				for (const from of PEOPLE) {
					const got = routes(NODES, links, from, cost, cut);
					for (const to of others(from)) expect(got.get(to)).toEqual(brute(NODES, links, from, to, cost, cut));
				}
			}
		}
	});
});

describe("mesh", () => {
	test("Tokyo to Tokyo stays in Tokyo, and the shortcut keeps it in the office", () => {
		expect(path(mesh(NODES, LINKS, "dai", ["emi"], "latency").routes.get("emi"))).toBe("dai tyo emi");
		const lan = mesh(NODES, [...LINKS, SHORTCUT], "dai", ["emi"], "latency").routes.get("emi");
		expect(path(lan)).toBe("dai emi");
	});

	test("each link carries one copy however many listeners sit behind it", () => {
		const call = mesh(NODES, LINKS, "alice", others("alice"), "latency");
		expect(call.load.get(key("sfo", "tyo"))).toBe(1);
		expect(call.load.get(key("dai", "tyo"))).toBe(1);
		expect(call.load.get(key("emi", "tyo"))).toBe(1);
		expect([...call.load.values()].every((n) => n === 1)).toBe(true);
	});

	test("reroutes around a cut link", () => {
		const cut = new Set([key("sfo", "tyo")]);
		const call = mesh(NODES, LINKS, "alice", ["dai"], "latency", cut);
		expect(path(call.routes.get("dai"))).toBe("alice sfo nyc tyo dai");
	});

	test("an island is unreachable rather than misrouted", () => {
		const cut = new Set(["sfo|tyo", "fra|tyo", "nyc|tyo"]);
		const call = mesh(NODES, LINKS, "alice", ["bob", "dai"], "latency", cut);
		expect(call.routes.get("dai")).toBeUndefined();
		expect(path(call.routes.get("bob"))).toBe("alice sfo nyc bob");
	});
});

describe("sfu", () => {
	test("Tokyo to Tokyo hairpins through the server", () => {
		const call = sfu(NODES, LINKS, SFU, "dai", ["emi"]);
		expect(path(call.routes.get("emi"))).toBe("dai tyo sfo nyc sfo tyo emi");
		expect(call.routes.get("emi")?.ms).toBe(184);
		// Up and back down the same links.
		expect(call.load.get(key("sfo", "tyo"))).toBe(2);
	});

	test("sends a copy per listener across shared links", () => {
		const call = sfu(NODES, LINKS, SFU, "alice", others("alice"));
		// dai and emi each get their own copy from the server, plus nothing shared.
		expect(call.load.get(key("sfo", "tyo"))).toBe(2);
		expect(mesh(NODES, LINKS, "alice", others("alice"), "latency").load.get(key("sfo", "tyo"))).toBe(1);
	});

	test("ignores the LAN shortcut", () => {
		const call = sfu(NODES, [...LINKS, SHORTCUT], SFU, "dai", ["emi"]);
		expect(path(call.routes.get("emi"))).toBe("dai tyo sfo nyc sfo tyo emi");
	});
});
