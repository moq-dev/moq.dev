// Section 6: one person talks on a five-person call. The relay mesh sends their audio along the cheapest routes, one
// copy per link, while a central SFU hairpins every stream through one server. Cut a link and watch it move.
import { createMemo, createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import { animate } from "./clock";
import { type Call, key, LINKS, type Link, mesh, NODES, PEOPLE, SFU, sfu } from "./route";
import { Button, Choice, COLOR, Figure, Hotspot, MONO } from "./ui";

const W = 520;
const H = 330;
const POS: Record<string, { x: number; y: number }> = {
	sfo: { x: 150, y: 150 },
	nyc: { x: 260, y: 62 },
	fra: { x: 370, y: 150 },
	tyo: { x: 260, y: 238 },
	alice: { x: 46, y: 150 },
	bob: { x: 380, y: 28 },
	carol: { x: 474, y: 150 },
	dai: { x: 170, y: 306 },
	emi: { x: 350, y: 306 },
};
const RELAYS = ["sfo", "nyc", "fra", "tyo"];
// Each link's latency sits beside it, clear of the packets.
const LABELS: Record<string, { x: number; y: number }> = {
	"nyc|sfo": { x: 184, y: 94 },
	"fra|nyc": { x: 336, y: 94 },
	"sfo|tyo": { x: 184, y: 214 },
	"fra|tyo": { x: 340, y: 214 },
	"fra|sfo": { x: 213, y: 142 },
	"nyc|tyo": { x: 286, y: 122 },
};
const SLOW = 90; // a packet crosses a link in its latency in ms divided by this, in seconds
const SPACING = 0.28; // seconds between packets on a link
const MOQ = COLOR.green;
const WEBRTC = COLOR.amber;

const linkKey = (l: Link) => key(l.a, l.b);

export default function RoutingDiagram() {
	const [mode, setMode] = createSignal<"moq" | "sfu">("moq");
	const [speaker, setSpeaker] = createSignal<string>("alice");
	const [cut, setCut] = createSignal<ReadonlySet<string>>(new Set());
	const [t, setT] = createSignal(0);
	const [news, setNews] = createSignal("alice is talking.");

	let root!: HTMLDivElement;
	onMount(() => {
		const clock = animate(root, (dt) => setT((t) => t + dt));
		onCleanup(() => clock.stop());
	});

	const listeners = () => PEOPLE.filter((p) => p !== speaker());
	const calls = createMemo(() => ({
		moq: mesh(NODES, LINKS, speaker(), listeners(), cut()),
		sfu: sfu(NODES, LINKS, SFU, speaker(), listeners(), cut()),
	}));
	const color = () => (mode() === "moq" ? MOQ : WEBRTC);

	// Every hop the drawn call uses, once per direction and copy.
	const flows = createMemo(() => {
		const out: { from: string; to: string; ms: number; copy: number; copies: number }[] = [];
		const seen = new Map<string, number>();
		for (const r of calls()[mode()].routes.values()) {
			if (!r) continue;
			// Through the SFU, every route starts with the speaker's one upload to the server.
			const upload = mode() === "sfu" ? r.path.indexOf(SFU) : r.path.length;
			r.path.slice(1).forEach((to, i) => {
				const from = r.path[i];
				const dir = `${from}>${to}`;
				const n = seen.get(dir) ?? 0;
				// Only the SFU's downlinks carry a copy per listener.
				if (i < upload && n > 0) return;
				seen.set(dir, n + 1);
				const ms = LINKS.find((l) => linkKey(l) === key(from, to))?.ms ?? 0;
				out.push({ from, to, ms, copy: n, copies: 0 });
			});
		}
		for (const f of out) f.copies = seen.get(`${f.from}>${f.to}`) ?? 1;
		return out;
	});

	const packets = createMemo(() =>
		flows().flatMap((f) => {
			const a = POS[f.from];
			const b = POS[f.to];
			const len = Math.hypot(b.x - a.x, b.y - a.y);
			// Copies of the same hop ride side by side, perpendicular to the link.
			const side = ((f.copy - (f.copies - 1) / 2) * 8) / len;
			const travel = Math.max(0.15, f.ms / SLOW);
			return Array.from({ length: Math.ceil(travel / SPACING) }, (_, i) => {
				const k = ((t() + i * SPACING) / travel) % 1;
				return { x: a.x + (b.x - a.x) * k - (b.y - a.y) * side, y: a.y + (b.y - a.y) * k + (b.x - a.x) * side };
			});
		}),
	);

	const longHaul = (c: Call) =>
		[...c.load].reduce((sum, [k, n]) => sum + (LINKS.find((l) => linkKey(l) === k)?.kind === "mesh" ? n : 0), 0);

	const toggleCut = (l: Link) => {
		const before = calls()[mode()].routes;
		const next = new Set(cut());
		const now = !next.delete(linkKey(l));
		if (now) next.add(linkKey(l));
		setCut(next);
		const moved = [...calls()[mode()].routes].flatMap(([p, r]) => {
			if (r?.path.join() === before.get(p)?.path.join()) return [];
			return [r ? `${p} now hears ${speaker()} via ${r.path.slice(1, -1).join(" → ")}` : `${p} is cut off`];
		});
		setNews(
			`${now ? "Cut" : "Restored"} ${l.a}–${l.b}. ${moved.length ? `${moved.join("; ")}.` : "No route used it."}`,
		);
	};

	const slowest = () =>
		Math.max(1, ...[calls().moq, calls().sfu].flatMap((c) => [...c.routes.values()].map((r) => r?.ms ?? 0)));

	return (
		<Figure
			label="Five people on a voice call, connected through relays in San Francisco, New York, Frankfurt, and Tokyo. Over the relay mesh, the speaker's audio takes the cheapest route to each listener, and each link carries one copy however many listeners sit behind it. Through one WebRTC SFU in New York, every stream goes to the server and back, one copy per listener. Links can be cut to watch routes fail over."
			news={news()}
			controls={
				<>
					<Choice
						label="show"
						value={mode()}
						onChange={setMode}
						options={[
							{ value: "moq", name: "MoQ relay mesh" },
							{ value: "sfu", name: "One WebRTC SFU" },
						]}
					/>
					<span class="text-ink">Click a link to cut it, or a person to let them talk.</span>
					<Show when={cut().size}>
						<Button
							onClick={() => {
								setCut(new Set<string>());
								setNews("Every link is back up.");
							}}
						>
							Restore links
						</Button>
					</Show>
				</>
			}
		>
			<div ref={root} class="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
				{/* biome-ignore lint/a11y/useSemanticElements: a fieldset can't hold SVG shapes. */}
				<svg viewBox={`0 0 ${W} ${H}`} class="block w-full" aria-label="The call's network" role="group">
					<For each={LINKS}>
						{(l) => {
							const a = POS[l.a];
							const b = POS[l.b];
							const down = () => cut().has(linkKey(l));
							const line = () => ({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
							return (
								<Show when={l.kind === "mesh"} fallback={<line {...line()} stroke={COLOR.line} stroke-width="1.5" />}>
									<Hotspot
										label={`${l.a} to ${l.b}, ${l.ms} ms, ${down() ? "cut" : "up"}`}
										pressed={!down()}
										onPress={() => toggleCut(l)}
									>
										{/* A fat invisible stroke, so a thin link is easy to hit. */}
										<line {...line()} stroke="transparent" stroke-width="22" />
										<line
											{...line()}
											stroke={down() ? COLOR.red : COLOR.line}
											stroke-width="3"
											stroke-dasharray={down() ? "3 7" : undefined}
											class="group-hover/spot:stroke-ink-3 group-focus-visible/spot:stroke-ink"
										/>
										<text
											x={LABELS[linkKey(l)].x}
											y={LABELS[linkKey(l)].y}
											text-anchor="middle"
											fill={down() ? COLOR.red : COLOR.neutral}
											font-size="11.5"
											font-family={MONO}
										>
											{down() ? "cut" : `${l.ms} ms`}
										</text>
									</Hotspot>
								</Show>
							);
						}}
					</For>

					<Index each={packets()}>
						{(p) => <circle cx={p().x} cy={p().y} r="4" fill={color()} class="pointer-events-none" />}
					</Index>

					<For each={RELAYS}>
						{(id) => {
							const server = () => mode() === "sfu" && id === SFU;
							return (
								<g class="pointer-events-none">
									<circle
										cx={POS[id].x}
										cy={POS[id].y}
										r="26"
										fill={COLOR.track}
										stroke={server() ? WEBRTC : COLOR.neutral}
										stroke-width={server() ? 3 : 1.5}
									/>
									<text
										x={POS[id].x}
										y={POS[id].y - 1}
										text-anchor="middle"
										fill={COLOR.text}
										font-size="14"
										font-weight="600"
									>
										{id}
									</text>
									<text
										x={POS[id].x}
										y={POS[id].y + 13}
										text-anchor="middle"
										fill={server() ? WEBRTC : COLOR.dim}
										font-size="10"
										font-family={MONO}
									>
										{server() ? "SFU" : mode() === "sfu" ? "router" : "relay"}
									</text>
								</g>
							);
						}}
					</For>

					<For each={PEOPLE}>
						{(p) => {
							const talking = () => speaker() === p;
							return (
								<Hotspot
									label={`${p} talks`}
									pressed={talking()}
									onPress={() => {
										setSpeaker(p);
										setNews(`${p} is talking.`);
									}}
								>
									<rect
										x={POS[p].x - 38}
										y={POS[p].y - 17}
										width="76"
										height="34"
										rx="17"
										fill={talking() ? color() : COLOR.track}
										stroke={talking() ? color() : COLOR.line}
										stroke-width="2"
										class="group-hover/spot:stroke-ink-3 group-focus-visible/spot:stroke-ink"
									/>
									<text
										x={POS[p].x}
										y={POS[p].y + 5}
										text-anchor="middle"
										fill={talking() ? "#052e14" : COLOR.text}
										font-size="14"
										font-weight={talking() ? "700" : "400"}
									>
										{p}
									</text>
								</Hotspot>
							);
						}}
					</For>
				</svg>

				<div class="rounded-xl bg-bg p-4">
					<p class="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
						<span class="font-medium text-ink">{speaker()} reaches</span>
						<span class="flex gap-3 font-mono text-xs">
							<span style={{ color: MOQ }}>MoQ mesh</span>
							<span style={{ color: WEBRTC }}>one SFU</span>
						</span>
					</p>
					<ul class="mt-3 flex flex-col gap-3">
						<For each={listeners()}>
							{(p) => (
								<li class="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2 text-sm">
									<span class="text-ink-2">{p}</span>
									<span class="flex flex-col gap-1">
										<Bar ms={calls().moq.routes.get(p)?.ms} of={slowest()} color={MOQ} />
										<Bar ms={calls().sfu.routes.get(p)?.ms} of={slowest()} color={WEBRTC} />
									</span>
								</li>
							)}
						</For>
					</ul>
					<p class="mt-4 border-t border-line pt-3 text-xs text-ink-3">
						Copies crossing long-haul links: <span style={{ color: MOQ }}>{longHaul(calls().moq)}</span> over the mesh,{" "}
						<span style={{ color: WEBRTC }}>{longHaul(calls().sfu)}</span> through the SFU.
					</p>
				</div>
			</div>
		</Figure>
	);
}

function Bar(props: { ms: number | undefined; of: number; color: string }) {
	return (
		<span class="flex items-center gap-2">
			<span class="h-2 flex-1">
				<span
					class="block h-full rounded-full transition-[width] duration-300 still:transition-none"
					style={{ width: `${((props.ms ?? 0) / props.of) * 100}%`, background: props.color }}
				/>
			</span>
			<span
				class="w-16 text-right font-mono text-xs"
				style={{ color: props.ms === undefined ? COLOR.red : props.color }}
			>
				{props.ms === undefined ? "cut off" : `${props.ms} ms`}
			</span>
		</span>
	);
}
