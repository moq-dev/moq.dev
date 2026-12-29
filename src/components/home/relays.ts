interface Relay {
	x: number;
	y: number;
	online: boolean;
	links: number[];
}

// Links index the full array, even when a relay is offline. Join each disconnected
// component to the first one by the shortest available edge.
export function bridgeRelays(relays: Relay[], connect: (a: number, b: number) => void) {
	const online = relays.map((relay, i) => (relay.online ? i : -1)).filter((i) => i !== -1);
	if (online.length < 2) return;

	const visited = new Set<number>();
	function visit(i: number) {
		visited.add(i);
		for (const next of relays[i].links) {
			if (!visited.has(next)) visit(next);
		}
	}

	visit(online[0]);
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
		visit(closest[1]);
	}
}
