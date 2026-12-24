// Section 5: publishers announce paths to their relay, the mesh passes them on, and every session watching a matching
// prefix updates its roster the moment the message lands.
import { createMemo, createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import { advance, animate } from "./clock";
import { type Client, Mesh, type Node, SETTLE, watchers } from "./gossip";
import { COLOR, Figure, Hotspot, MONO, Swatch } from "./ui";

const RELAYS = [
	{ name: "sfo", x: 185, y: 140 },
	{ name: "fra", x: 335, y: 62 },
	{ name: "sin", x: 335, y: 218 },
];
const CLIENTS: (Client & { x: number; y: number })[] = [
	{ name: "alice", relay: 0, publishes: "room/alice", watches: "room", x: 58, y: 82 },
	{ name: "harbor", relay: 0, watches: "boat", x: 58, y: 198 },
	{ name: "bob", relay: 1, publishes: "room/bob", watches: "room", x: 462, y: 30 },
	{ name: "cam-1", relay: 1, publishes: "boat/cam-1", x: 462, y: 100 },
	{ name: "carol", relay: 2, publishes: "room/carol", watches: "room", x: 462, y: 218 },
];
const ONLINE = ["alice", "bob", "cam-1"]; // carol starts offline, so there's someone to bring online

const W = 520;
const H = 260;
const BOX = { w: 96, h: 36 };
const FRESH = 1.2; // seconds a new roster entry stays highlighted

const pos = (n: Node) => ("relay" in n ? RELAYS[n.relay] : CLIENTS[n.client]);

export default function DiscoveryDiagram() {
	const mesh = new Mesh(RELAYS.length, CLIENTS);
	const [frame, redraw] = createSignal(undefined, { equals: false });
	const [news, setNews] = createSignal("alice, bob, and cam-1 are online. carol isn't yet.");
	const tick = (dt: number) => {
		mesh.step(dt);
		redraw();
	};
	CLIENTS.forEach((c, i) => {
		if (ONLINE.includes(c.name)) mesh.set(i, true);
	});
	advance(SETTLE + FRESH, tick);

	let root!: HTMLDivElement;
	let clock: ReturnType<typeof animate> | undefined;
	onMount(() => {
		clock = animate(root, tick);
		onCleanup(() => clock?.stop());
	});

	const toggle = (i: number, path: string) => {
		const online = !mesh.online[i];
		mesh.set(i, online);
		const who = watchers(CLIENTS, path, i).map((w) => CLIENTS[w].name);
		setNews(
			`${CLIENTS[i].name} ${online ? "announced" : "withdrew"} ${path}, and ${who.join(" and ")} heard about it.`,
		);
		// With motion paused, jump straight to the settled rosters.
		if (clock?.live()) redraw();
		else advance(SETTLE + FRESH, tick);
	};

	const view = createMemo(() => {
		frame();
		return {
			t: mesh.t,
			online: [...mesh.online],
			rosters: mesh.roster.map((r) => [...r].sort(([a], [b]) => a.localeCompare(b))),
			messages: mesh.inflight.map((m) => {
				const a = pos(m.from);
				const b = pos(m.to);
				const k = Math.max(0, Math.min(1, (mesh.t - m.sent) / (m.arrives - m.sent)));
				return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, kind: m.kind, path: m.path };
			}),
		};
	});

	return (
		<Figure
			label="Five sessions connect to three meshed relays. Alice, Bob, and Carol each publish a path under room and watch the room prefix; a camera publishes under boat, and a harbor screen watches boat. Taking a publisher online or offline sends an announcement or withdrawal through the relays to every matching watcher, whose roster updates without polling."
			news={news()}
			controls={
				<>
					<span class="text-ink">Click a publisher to take it online or offline.</span>
					<span class="flex items-center gap-3">
						<Swatch color={COLOR.green}>announce</Swatch>
						<Swatch color={COLOR.red}>withdraw</Swatch>
					</span>
				</>
			}
		>
			<div ref={root} class="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
				{/* biome-ignore lint/a11y/useSemanticElements: a fieldset can't hold SVG shapes. */}
				<svg viewBox={`0 0 ${W} ${H}`} class="block w-full" aria-label="The relay mesh" role="group">
					<For each={RELAYS}>
						{(a, i) => (
							<For each={RELAYS.slice(i() + 1)}>
								{(b) => <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={COLOR.line} stroke-width="3" />}
							</For>
						)}
					</For>
					<For each={CLIENTS}>
						{(c) => (
							<line
								x1={c.x}
								y1={c.y}
								x2={RELAYS[c.relay].x}
								y2={RELAYS[c.relay].y}
								stroke={COLOR.line}
								stroke-width="1.5"
							/>
						)}
					</For>
					<For each={RELAYS}>
						{(r) => (
							<g>
								<circle cx={r.x} cy={r.y} r="27" fill={COLOR.track} stroke={COLOR.neutral} stroke-width="1.5" />
								<text x={r.x} y={r.y - 1} text-anchor="middle" fill={COLOR.text} font-size="14" font-weight="600">
									{r.name}
								</text>
								<text x={r.x} y={r.y + 13} text-anchor="middle" fill={COLOR.dim} font-size="10" font-family={MONO}>
									relay
								</text>
							</g>
						)}
					</For>
					<For each={CLIENTS}>
						{(c, i) => {
							const on = () => view().online[i()];
							const box = () => (
								<>
									<rect
										x={c.x - BOX.w / 2}
										y={c.y - BOX.h / 2}
										width={BOX.w}
										height={BOX.h}
										rx="10"
										fill={COLOR.track}
										stroke={on() ? COLOR.green : COLOR.line}
										stroke-width="2"
										class="group-hover/spot:stroke-ink-3 group-focus-visible/spot:stroke-ink"
									/>
									<Show when={c.publishes}>
										<circle cx={c.x - BOX.w / 2 + 15} cy={c.y} r="4.5" fill={on() ? COLOR.green : COLOR.dim} />
									</Show>
									<text
										x={c.x + (c.publishes ? 8 : 0)}
										y={c.y + 5}
										text-anchor="middle"
										fill={on() || !c.publishes ? COLOR.text : COLOR.neutral}
										font-size="14"
									>
										{c.name}
									</text>
								</>
							);
							return (
								<Show when={c.publishes} fallback={<g>{box()}</g>}>
									{(path) => (
										<Hotspot
											label={`${c.name}, publishing ${path()}`}
											pressed={on()}
											onPress={() => toggle(i(), path())}
										>
											{box()}
										</Hotspot>
									)}
								</Show>
							);
						}}
					</For>
					{/* Fresh objects every frame, so reuse the elements by position rather than rebuilding them. */}
					<Index each={view().messages}>
						{(m) => {
							const color = () => (m().kind === "announce" ? COLOR.green : COLOR.red);
							return (
								<g class="pointer-events-none">
									<circle cx={m().x} cy={m().y} r="6" fill={color()} />
									<text
										x={m().x}
										y={m().y - 11}
										text-anchor="middle"
										fill={color()}
										stroke={COLOR.track}
										stroke-width="4"
										paint-order="stroke"
										font-size="12"
										font-weight="600"
										font-family={MONO}
									>
										{m().kind === "announce" ? "+" : "−"}
										{m().path}
									</text>
								</g>
							);
						}}
					</Index>
				</svg>

				<ul class="grid grid-cols-2 gap-2" aria-label="What each watcher sees">
					<For each={CLIENTS}>
						{(c, i) => (
							<Show when={c.watches}>
								{(prefix) => (
									<li class="rounded-lg bg-bg p-3 text-sm">
										<p class="flex items-baseline justify-between gap-2">
											<span class="font-medium text-ink">{c.name}</span>
											<span class="text-xs text-ink-3">
												watches <code class="font-mono text-ink-2">{prefix()}</code>
											</span>
										</p>
										<ul class="mt-1.5 min-h-10 font-mono text-xs leading-5">
											<Index each={view().rosters[i()]} fallback={<li class="text-ink-3">nobody yet</li>}>
												{(entry) => (
													<li style={{ color: view().t - entry()[1] < FRESH ? COLOR.green : COLOR.text }}>
														{entry()[0]}
													</li>
												)}
											</Index>
										</ul>
									</li>
								)}
							</Show>
						)}
					</For>
				</ul>
			</div>
		</Figure>
	);
}
