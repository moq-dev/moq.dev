// Section 1: three of the drone's tracks over HTTP/2 (one TCP byte stream) and over QUIC, losing the same packet. What
// each stream delivers drives a live picture, so a blocked stream is a frozen one.
import { createMemo, createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import { advance, animate } from "./clock";
import { Feed } from "./feed";
import { track } from "./feeds";
import { DETECT, FLIGHT, GAP, HISTORY, type Order, playhead, STREAMS, send } from "./hol";
import { Button, Choice, COLOR, Figure, MONO, Swatch } from "./ui";

const KRAKEN = ["/voice/kraken-1.svg", "/voice/kraken-2.svg"];
const KRAKEN_FPS = 4;
const STREAM_TRACKS = [track("camera"), track("lidar"), track("telemetry")];

const SPEED = 0.6; // slowed down so each packet can be followed
const START = 3.9; // pre-seeded so the first paint shows a packet missing
const FOOTAGE = 6; // where in the flight the pictures start

// Until the first click, the network eats one packet every AUTO packets on its own.
const AUTO = 40;
const AUTO_AT = 14;

const W = 440;
const X0 = 14; // the sender
const X1 = W - 14; // the receiver
const H = 84;
const LANE = 21;
const DOT = 4.5;

type Transport = "webtransport" | "quic" | "websocket";
interface Row {
	title: string;
	subtitle: string;
	order: Order;
}

const HTTP2: Row = { title: "HTTP/2", subtitle: "over TCP", order: "connection" };
// The transports MoQ runs on, each drawn as the second row when picked.
const TRANSPORTS: Record<Transport, Row> = {
	webtransport: { title: "WebTransport", subtitle: "HTTP/3 over QUIC, in browsers", order: "stream" },
	quic: { title: "Raw QUIC", subtitle: "native apps, no HTTP/3", order: "stream" },
	websocket: { title: "WebSocket", subtitle: "qmux over TCP, the fallback", order: "connection" },
};

interface Dot {
	x: number;
	y: number;
	color: string;
	state: "flying" | "retransmit" | "waiting";
}

export default function TransportDiagram() {
	const [t, setT] = createSignal(START);
	const [transport, setTransport] = createSignal<Transport>("webtransport");
	const [manual, setManual] = createSignal<readonly number[]>([]);
	let auto = Number.POSITIVE_INFINITY; // sequence numbers from here on are only lost by a click

	let root!: HTMLDivElement;
	let clock: ReturnType<typeof animate> | undefined;
	const step = (dt: number) => setT((t) => t + dt * SPEED);
	onMount(() => {
		clock = animate(root, step);
		onCleanup(() => clock?.stop());
	});

	const drop = () => {
		// The next packet to leave that isn't already doomed, so every press costs another one.
		let next = Math.ceil(t() / GAP);
		if (auto === Number.POSITIVE_INFINITY) auto = next;
		while (manual().includes(next)) next++;
		setManual([...manual(), next]);
		// With motion paused, jump to after the packets behind the loss arrive and before its retransmit does.
		if (!clock?.live()) advance((next * GAP - t() + (GAP + FLIGHT + DETECT + FLIGHT) / 2) / SPEED, step);
	};

	// Everything still in flight or waiting was sent after this.
	const from = () => t() - HISTORY - FLIGHT - DETECT - 1;
	const losses = createMemo(() => {
		const set = new Set(manual());
		for (let seq = Math.max(0, Math.floor(from() / GAP)); seq * GAP < t() + GAP && seq < auto; seq++) {
			if (seq % AUTO === AUTO_AT) set.add(seq);
		}
		return set;
	});

	const news = () => {
		const last = manual().at(-1);
		if (last === undefined) return "Both connections lose the same packets.";
		const stream = STREAM_TRACKS[last % STREAMS].name;
		const row = TRANSPORTS[transport()];
		const other =
			row.order === "stream"
				? `${row.title} only holds back ${stream}.`
				: `${row.title} also runs on TCP, so it does too.`;
		return `Dropped a ${stream} packet. HTTP/2 holds back every stream until the retransmit; ${other}`;
	};

	const rows = (): Row[] => [HTTP2, TRANSPORTS[transport()]];

	return (
		<Figure
			label="Two connections carry the drone's camera, lidar, and telemetry, and the network loses the same packet on both. Over HTTP/2 on TCP, all three pictures freeze until the retransmit. Over QUIC, only the stream that lost the packet freezes."
			news={news()}
			controls={
				<>
					<Button primary onClick={drop}>
						Drop a packet
					</Button>
					<Choice
						label="compare"
						value={transport()}
						onChange={setTransport}
						options={[
							{ value: "webtransport", name: "WebTransport" },
							{ value: "quic", name: "Raw QUIC" },
							{ value: "websocket", name: "WebSocket fallback" },
						]}
					/>
					<span class="flex flex-wrap items-center gap-x-3 gap-y-1 lg:ml-auto">
						<Swatch color={COLOR.amber}>waiting on a lost packet</Swatch>
					</span>
				</>
			}
		>
			<div ref={root} class="flex flex-col gap-4">
				<Index each={rows()}>{(row) => <RowView row={row()} t={t()} from={from()} lost={losses()} />}</Index>
			</div>
		</Figure>
	);
}

function RowView(props: { row: Row; t: number; from: number; lost: ReadonlySet<number> }) {
	const single = () => props.row.order === "connection";
	const lane = (stream: number) => (single() ? H / 2 : LANE * (stream + 1));
	const packets = createMemo(() => send(props.from, props.t, props.lost, props.row.order));

	// The krakens chew on the lost packet's first copy halfway across.
	const kraken = createMemo(() => {
		for (const p of packets()) {
			const age = props.t - p.sent;
			if (p.lost && age > FLIGHT * 0.25 && age < FLIGHT * 0.5 + 0.5) return lane(p.stream);
		}
		return undefined;
	});

	const dots = createMemo(() => {
		const { t } = props;
		const out: Dot[] = [];
		const waiting = new Map<number, number>(); // per lane, how many are already stacked
		for (const p of packets()) {
			const color = STREAM_TRACKS[p.stream].color;
			const y = lane(p.stream);
			const x = (sent: number) => X0 + ((t - sent) / FLIGHT) * (X1 - X0);
			if (p.lost && t < p.sent + FLIGHT / 2) out.push({ x: x(p.sent), y, color: COLOR.red, state: "flying" });
			const leave = p.lost ? p.sent + DETECT : p.sent;
			if (t < leave || t >= p.deliver) continue;
			if (t < p.arrive) out.push({ x: x(leave), y, color, state: p.lost ? "retransmit" : "flying" });
			else {
				// Stack against the receiver in arrival order, the newest furthest back.
				const n = waiting.get(y) ?? 0;
				waiting.set(y, n + 1);
				out.push({ x: X1 - n * (DOT * 2 + 2), y, color, state: "waiting" });
			}
		}
		return out;
	});

	const heads = createMemo(() => STREAM_TRACKS.map((_, s) => playhead(packets(), s, props.t)));
	const frozen = (s: number) => heads()[s] < props.t - FLIGHT - 0.05;
	const status = () => {
		const n = STREAM_TRACKS.filter((_, s) => frozen(s)).length;
		return n ? `${n} of ${STREAMS} frozen` : "all live";
	};

	return (
		<div class="grid items-center gap-x-6 gap-y-3 rounded-xl bg-bg p-3 sm:p-4 lg:grid-cols-[9rem_minmax(0,1fr)_25rem]">
			<div class="flex items-baseline justify-between gap-3 lg:block">
				<h3 class="font-semibold text-ink">{props.row.title}</h3>
				<p class="hidden text-xs text-ink-3 sm:block">{props.row.subtitle}</p>
				<p
					class="font-mono text-xs lg:mt-2"
					classList={{ "text-amber-400": status() !== "all live", "text-accent-ink": status() === "all live" }}
				>
					{status()}
				</p>
			</div>

			<svg viewBox={`0 0 ${W} ${H}`} class="block w-full" aria-hidden="true">
				<rect x="0.5" y="0.5" width={W - 1} height={H - 1} rx="10" fill={COLOR.track} stroke={COLOR.line} />
				<Show
					when={single()}
					fallback={
						<For each={STREAM_TRACKS}>
							{(track, s) => (
								<line x1={X0} x2={X1} y1={lane(s())} y2={lane(s())} stroke={track.color} stroke-opacity="0.25" />
							)}
						</For>
					}
				>
					<line x1={X0} x2={X1} y1={H / 2} y2={H / 2} stroke={COLOR.line} />
				</Show>
				<text x={X0 - 4} y={H - 7} fill={COLOR.dim} font-size="10.5" font-family={MONO}>
					{single() ? "one ordered byte stream" : ""}
				</text>
				<Index each={dots()}>
					{(d) => (
						<circle
							cx={d().x}
							cy={d().y}
							r={DOT}
							fill={d().color}
							fill-opacity={d().state === "waiting" ? 0.35 : 1}
							stroke={d().state === "flying" ? "none" : COLOR.amber}
							stroke-width="1.75"
						/>
					)}
				</Index>
				<Show when={kraken()}>
					{(y) => (
						<image
							href={KRAKEN[Math.floor(props.t * KRAKEN_FPS) % 2]}
							x={W / 2 - 15}
							y={y() - 15}
							width="30"
							height="30"
						/>
					)}
				</Show>
			</svg>

			<ul class="grid grid-cols-3 gap-2">
				<For each={STREAM_TRACKS}>
					{(track, s) => (
						<li
							class="relative overflow-hidden rounded-lg border-2 transition-colors duration-150"
							classList={{ "border-amber-500": frozen(s()), "border-line": !frozen(s()) }}
						>
							<Feed track={track} at={FOOTAGE + heads()[s()]} class={frozen(s()) ? "opacity-50" : ""} />
							<span
								class="block px-1.5 py-1 font-mono text-[0.68rem]"
								style={{ color: frozen(s()) ? COLOR.amber : track.color }}
							>
								{frozen(s()) ? "frozen" : track.name}
							</span>
						</li>
					)}
				</For>
			</ul>
		</div>
	);
}
