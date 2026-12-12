// Section 6: one person talks on a five-person call. The relay mesh sends their audio along the cheapest routes,
// one copy per link, while a central SFU hairpins every stream through one server. Cut links, change what a route
// costs, or open a LAN shortcut, and watch the routes move.
import { createMemo, createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import { animate } from "./clock";
import {
	type Call,
	type Cost,
	hops,
	key,
	LINKS,
	type Link,
	mesh,
	NODES,
	PEOPLE,
	type Route,
	SFU,
	SHORTCUT,
	sfu,
} from "./route";
import { Button, COLOR, Figure, MONO, Swatch } from "./ui";

const W = 600;
const H = 290;
const POS: Record<string, { x: number; y: number }> = {
	sfo: { x: 170, y: 130 },
	nyc: { x: 300, y: 60 },
	fra: { x: 430, y: 130 },
	tyo: { x: 300, y: 200 },
	alice: { x: 58, y: 130 },
	bob: { x: 420, y: 24 },
	carol: { x: 542, y: 130 },
	dai: { x: 215, y: 250 },
	emi: { x: 385, y: 250 },
};
const REGION: Record<string, string> = { sfo: "US-West", nyc: "US-East", fra: "EU", tyo: "Tokyo" };
// Where along each mesh link its cost label sits, so the two diagonals don't label the same crossing.
const LABEL_AT: Record<string, number> = { "fra|sfo": 0.3, "nyc|tyo": 0.32 };
const RELAY_R = 22;
const SHORTCUT_Y = 288; // the LAN arc's control point, below the office
const SLOW = 90; // a packet crosses a link in its latency in ms divided by this, in seconds, slow enough to follow
const SPACING = 0.28; // seconds between packets on a link

const linkKey = (l: Link) => key(l.a, l.b);
const ALL = [...LINKS, SHORTCUT];
const CUTTABLE = ALL.filter((l) => l.kind !== "access");

export default function RoutingDiagram() {
	const [mode, setMode] = createSignal<"moq" | "sfu">("moq");
	const [speaker, setSpeaker] = createSignal<string>("alice");
	const [cost, setCost] = createSignal<Cost>("latency");
	const [shortcut, setShortcut] = createSignal(false);
	const [cut, setCut] = createSignal<ReadonlySet<string>>(new Set());
	const [t, setT] = createSignal(0);
	const [news, setNews] = createSignal("");

	let root!: HTMLDivElement;
	onMount(() => {
		const clock = animate(root, (dt) => setT((t) => t + dt));
		onCleanup(() => clock.stop());
	});

	const listeners = () => PEOPLE.filter((p) => p !== speaker());
	const links = () => (shortcut() ? ALL : LINKS);
	const calls = createMemo(() => ({
		moq: mesh(NODES, links(), speaker(), listeners(), cost(), cut()),
		sfu: sfu(NODES, links(), SFU, speaker(), listeners(), cut()),
	}));
	const call = () => calls()[mode()];

	// Every link the drawn call uses, once per direction and copy.
	const flows = createMemo(() => {
		const out: { from: string; to: string; ms: number; copy: number; copies: number }[] = [];
		const seen = new Map<string, number>();
		const c = call();
		for (const r of c.routes.values()) {
			if (!r) continue;
			// Through the SFU, every route starts with the speaker's one upload to the server.
			const upload = mode() === "sfu" ? r.path.indexOf(SFU) : r.path.length;
			r.path.slice(1).forEach((to, i) => {
				const from = r.path[i];
				const k = key(from, to);
				const ms = ALL.find((l) => linkKey(l) === k)?.ms ?? 0;
				// The mesh sends one copy per link, and the SFU receives one upload, so a hop shared by several routes is
				// drawn once; only the SFU's downlinks carry a copy per listener.
				const dir = `${from}>${to}`;
				const n = seen.get(dir) ?? 0;
				if (i < upload && n > 0) return;
				seen.set(dir, n + 1);
				out.push({ from, to, ms, copy: n, copies: 0 });
			});
		}
		for (const f of out) f.copies = seen.get(`${f.from}>${f.to}`) ?? 1;
		return out;
	});

	const longHaul = (c: Call) =>
		[...c.load].reduce((sum, [k, n]) => sum + (LINKS.find((l) => linkKey(l) === k)?.kind === "mesh" ? n : 0), 0);
	const via = (r: Route) => r.path.join(" → ");

	const summary = (c: Call) => {
		const reached = [...c.routes.values()].filter((r) => r !== undefined);
		if (!reached.length) return "no listener can be reached";
		const lost = [...c.routes].filter(([, r]) => !r).map(([p]) => p);
		const slowest = Math.max(...reached.map((r) => r.ms));
		const out = `the farthest listener hears ${speaker()} after ${slowest} ms, with ${longHaul(c)} copies crossing long-haul links`;
		return lost.length ? `${out}, and ${lost.join(" and ")} can't be reached` : out;
	};
	const describe = (what: string) => {
		const c = calls();
		setNews(`${what} Over the relay mesh, ${summary(c.moq)}. Through the SFU, ${summary(c.sfu)}.`);
	};

	const toggleCut = (l: Link) => {
		const k = linkKey(l);
		const before = call().routes;
		const next = new Set(cut());
		const now = !next.has(k);
		if (now) next.add(k);
		else next.delete(k);
		setCut(next);
		// What changed for the drawn mode's listeners.
		const changed = [...call().routes].flatMap(([p, r]) => {
			const was = before.get(p);
			if (!r) return was ? [`${p} can't be reached`] : [];
			if (!was) return [`${p} is back via ${via(r)} (${r.ms} ms)`];
			return r.path.join() !== was.path.join() ? [`${p} now via ${via(r)} (${r.ms} ms)`] : [];
		});
		describe(
			`${now ? "Cut" : "Restored"} ${l.a}–${l.b}.${changed.length ? ` ${changed.join("; ")}.` : " No route used it."}`,
		);
	};

	const at = (id: string) => POS[id];
	const point = (l: Link, k: number) => {
		const a = at(l.a);
		const b = at(l.b);
		return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
	};
	// The shortcut is an arc under the office; everything else is straight.
	const along = (from: string, to: string, k: number, offset: number) => {
		const a = at(from);
		const b = at(to);
		if (key(from, to) === linkKey(SHORTCUT)) {
			const c = { x: (a.x + b.x) / 2, y: SHORTCUT_Y };
			const u = 1 - k;
			return {
				x: u * u * a.x + 2 * u * k * c.x + k * k * b.x,
				y: u * u * a.y + 2 * u * k * c.y + k * k * b.y + offset,
			};
		}
		const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
		// Copies of the same hop ride side by side, perpendicular to the link.
		return {
			x: a.x + (b.x - a.x) * k + (-(b.y - a.y) / len) * offset,
			y: a.y + (b.y - a.y) * k + ((b.x - a.x) / len) * offset,
		};
	};

	const packets = createMemo(() =>
		flows().flatMap((f) => {
			const travel = Math.max(0.15, f.ms / SLOW);
			const offset = (f.copy - (f.copies - 1) / 2) * 6;
			const n = Math.ceil(travel / SPACING);
			return Array.from({ length: n }, (_, i) => {
				const k = ((((t() + i * SPACING) / travel) % 1) + 1) % 1;
				return along(f.from, f.to, k, offset);
			});
		}),
	);

	const copies = createMemo(() => {
		const out: { k: string; n: number }[] = [];
		for (const [k, n] of call().load) if (n > 1) out.push({ k, n });
		return out;
	});

	const label =
		"Five people on a voice call, connected through relays in US-West, US-East, EU, and Tokyo. Over the relay mesh, the speaker's audio follows the lowest-cost route to each listener, and each link carries one copy however many listeners sit behind it, so audio between the two Tokyo callers stays in Tokyo. Through a central WebRTC SFU in US-East, every stream goes to the server and back, one copy per listener. Links can be cut to watch routes fail over, costs switched between latency and hop count, and a LAN shortcut opened between the two Tokyo callers.";

	return (
		<Figure
			label={label}
			controls={
				<>
					<span class="flex w-full flex-wrap items-center gap-2">
						<span class="label">route via</span>
						<Button
							pressed={mode() === "moq"}
							onClick={() => {
								setMode("moq");
								describe("Drawing the relay mesh.");
							}}
						>
							MoQ relay mesh
						</Button>
						<Button
							pressed={mode() === "sfu"}
							onClick={() => {
								setMode("sfu");
								describe(`Drawing a WebRTC SFU in ${SFU}.`);
							}}
						>
							WebRTC SFU
						</Button>
						<span class="label ml-2">talking</span>
						<For each={PEOPLE}>
							{(p) => (
								<Button
									pressed={speaker() === p}
									onClick={() => {
										setSpeaker(p);
										describe(`${p} is talking.`);
									}}
									class="px-2!"
								>
									{p}
								</Button>
							)}
						</For>
					</span>
					<span class="flex w-full flex-wrap items-center gap-2">
						<span class="label">route cost</span>
						<Button
							pressed={cost() === "latency"}
							onClick={() => {
								setCost("latency");
								describe("Each link now costs its latency in milliseconds.");
							}}
						>
							latency (ms)
						</Button>
						<Button
							pressed={cost() === "hops"}
							onClick={() => {
								setCost("hops");
								describe("Each link now costs 1, so routes rank by hop count.");
							}}
						>
							1 per hop
						</Button>
						<Button
							pressed={shortcut()}
							onClick={() => {
								setShortcut(!shortcut());
								// It comes back up, not still cut from last time.
								if (cut().has(linkKey(SHORTCUT))) {
									const next = new Set(cut());
									next.delete(linkKey(SHORTCUT));
									setCut(next);
								}
								describe(
									shortcut()
										? "dai and emi also connect over their office LAN."
										: "The LAN shortcut is gone; dai and emi meet at the Tokyo relay.",
								);
							}}
						>
							dai ↔ emi LAN shortcut
						</Button>
					</span>
					<span class="flex w-full flex-wrap items-center gap-2">
						<span class="label">links</span>
						<For each={CUTTABLE}>
							{(l) => (
								<Show when={l.kind !== "shortcut" || shortcut()}>
									<Button
										pressed={!cut().has(linkKey(l))}
										onClick={() => toggleCut(l)}
										label={`${l.a} to ${l.b} link, ${cut().has(linkKey(l)) ? "cut" : "up"}`}
										class="px-2! font-mono text-xs!"
									>
										{l.a}–{l.b}
									</Button>
								</Show>
							)}
						</For>
					</span>
					<span class="flex flex-wrap items-center gap-x-3 gap-y-1">
						<Swatch color={COLOR.green}>audio</Swatch>
						<Swatch color={COLOR.red} outline>
							cut
						</Swatch>
						<span class="text-xs text-ink-3">Click a link to cut it.</span>
					</span>
					<p class="min-h-5 w-full text-xs text-ink-3" aria-live="polite">
						{news()}
					</p>
				</>
			}
		>
			<div ref={root}>
				<svg viewBox={`0 0 ${W} ${H}`} class="block w-full" aria-hidden="true">
					<For each={[...LINKS, SHORTCUT]}>
						{(l) => {
							const k = linkKey(l);
							const down = () => cut().has(k);
							const shown = () => l.kind !== "shortcut" || shortcut();
							const a = at(l.a);
							const b = at(l.b);
							const d =
								l.kind === "shortcut"
									? `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${SHORTCUT_Y} ${b.x} ${b.y}`
									: `M${a.x} ${a.y} L${b.x} ${b.y}`;
							const mid = point(l, LABEL_AT[k] ?? 0.5);
							return (
								<Show when={shown()}>
									{/* biome-ignore lint/a11y/noStaticElementInteractions: the mouse path; the buttons below handle the keyboard. */}
									<g
										class={l.kind === "access" ? undefined : "cursor-pointer"}
										onClick={() => l.kind !== "access" && toggleCut(l)}
									>
										{/* A fat invisible stroke, so a thin link is easy to click. */}
										<path d={d} stroke="transparent" stroke-width="14" fill="none" />
										<path
											d={d}
											fill="none"
											stroke={down() ? COLOR.red : COLOR.line}
											stroke-width={l.kind === "access" ? 1.5 : 2}
											stroke-dasharray={down() || l.kind === "shortcut" ? "5 4" : undefined}
										/>
										<Show when={l.kind !== "access"}>
											<text
												x={l.kind === "shortcut" ? mid.x : mid.x + 4}
												y={l.kind === "shortcut" ? SHORTCUT_Y - 26 : mid.y - 4}
												text-anchor={l.kind === "shortcut" ? "middle" : "start"}
												fill={down() ? COLOR.red : COLOR.dim}
												font-size="9.5"
												font-family={MONO}
											>
												{down()
													? "✕ cut"
													: `${cost() === "hops" && mode() === "moq" ? "1 hop" : `${l.ms} ms`}${l.kind === "shortcut" ? " · LAN" : ""}`}
											</text>
										</Show>
									</g>
								</Show>
							);
						}}
					</For>

					<Index each={packets()}>{(p) => <circle cx={p().x} cy={p().y} r="3" fill={COLOR.green} />}</Index>

					<Index each={copies()}>
						{(c) => {
							// `Index` reuses this label for whichever link now sits at its position, so read the link each time.
							const m = () => {
								const [a, b] = c().k.split("|");
								return along(a, b, 0.62, 0);
							};
							return (
								<text
									x={m().x + 7}
									y={m().y + 12}
									fill={COLOR.amber}
									font-size="10"
									font-weight="600"
									font-family={MONO}
								>
									×{c().n}
								</text>
							);
						}}
					</Index>

					<For each={Object.keys(REGION)}>
						{(id) => {
							const p = at(id);
							const server = () => mode() === "sfu" && id === SFU;
							return (
								<g>
									<circle
										cx={p.x}
										cy={p.y}
										r={RELAY_R}
										fill={COLOR.track}
										stroke={server() ? COLOR.amber : COLOR.neutral}
										stroke-width={server() ? 2.5 : 1.5}
									/>
									<text x={p.x} y={p.y - 1} text-anchor="middle" fill={COLOR.text} font-size="12" font-weight="600">
										{id}
									</text>
									<text
										x={p.x}
										y={p.y + 11}
										text-anchor="middle"
										fill={server() ? COLOR.amber : COLOR.dim}
										font-size="8.5"
										font-family={MONO}
									>
										{server() ? "SFU" : mode() === "sfu" ? "router" : "relay"}
									</text>
									<text
										x={p.x}
										y={id === "nyc" ? p.y - RELAY_R - 5 : p.y + RELAY_R + 12}
										text-anchor="middle"
										fill={COLOR.neutral}
										font-size="9.5"
									>
										{REGION[id]}
									</text>
								</g>
							);
						}}
					</For>

					<For each={PEOPLE}>
						{(p) => {
							const pos = at(p);
							const talking = () => speaker() === p;
							return (
								// biome-ignore lint/a11y/noStaticElementInteractions: the mouse path; the buttons below handle the keyboard.
								<g
									class="cursor-pointer"
									onClick={() => {
										setSpeaker(p);
										describe(`${p} is talking.`);
									}}
								>
									<rect
										x={pos.x - 30}
										y={pos.y - 12}
										width="60"
										height="24"
										rx="7"
										fill={COLOR.track}
										stroke={talking() ? COLOR.green : COLOR.line}
										stroke-width="1.5"
									/>
									<text x={pos.x} y={pos.y + 4} text-anchor="middle" fill={COLOR.text} font-size="11.5">
										{p}
									</text>
								</g>
							);
						}}
					</For>
				</svg>

				<table class="mt-3 w-full text-left text-xs">
					<thead class="text-ink-3">
						<tr>
							<th class="label py-1 pr-2 font-normal">{speaker()} → </th>
							<th class="label py-1 pr-2 font-normal" classList={{ "text-accent-ink": mode() === "moq" }}>
								MoQ relay mesh
							</th>
							<th class="label py-1 font-normal" classList={{ "text-amber-300": mode() === "sfu" }}>
								WebRTC SFU ({SFU})
							</th>
						</tr>
					</thead>
					<tbody class="font-mono">
						<For each={listeners()}>
							{(p) => {
								const m = () => calls().moq.routes.get(p);
								const s = () => calls().sfu.routes.get(p);
								return (
									<tr class="border-t border-line/60">
										{/* Inline, to beat the site's unlayered right-aligned first column. */}
										<td class="py-1 pr-2 font-sans text-ink" style={{ "text-align": "left" }}>
											{p}
										</td>
										<td class="py-1 pr-2" classList={{ "text-ink": mode() === "moq", "text-ink-3": mode() !== "moq" }}>
											{m() ? `${m()?.ms} ms · ${hops(m()?.path ?? []).length} hops` : "unreachable"}
										</td>
										<td class="py-1" classList={{ "text-ink": mode() === "sfu", "text-ink-3": mode() !== "sfu" }}>
											{s() ? `${s()?.ms} ms · ${hops(s()?.path ?? []).length} hops` : "unreachable"}
										</td>
									</tr>
								);
							}}
						</For>
						<tr class="border-t border-line/60">
							<td class="py-1 pr-2 font-sans text-ink-3" style={{ "text-align": "left" }}>
								long-haul copies
							</td>
							<td class="py-1 pr-2 text-ink-2">{longHaul(calls().moq)}</td>
							<td class="py-1 text-ink-2">{longHaul(calls().sfu)}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</Figure>
	);
}
