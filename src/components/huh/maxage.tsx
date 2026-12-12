// Section 8: one broadcast, one relay, three viewers with their own `Subscriber Max Age`. Congest the uplink and
// each viewer handles the backlog its own way, while the publisher still uploads every group once.
import { createMemo, createSignal, createUniqueId, For, Index, onCleanup, onMount, Show } from "solid-js";
import { type Clock, CONGESTED, CONGESTION, type Fate, GROUP, NORMAL, overdue, Sim, type Viewer } from "./age";
import { advance, animate } from "./clock";
import { Button, COLOR, Figure, MONO, Slider, Swatch } from "./ui";

const VIEWERS: Viewer[] = [
	{ name: "Operator / Call", maxAge: 0.5 },
	{ name: "Couch Viewer", maxAge: 4 },
	{ name: "Archive Recorder", maxAge: 30 },
];
const AGES = [0, 0.25, 0.5, 1, 2, 4, 8, 15, 30, 60];
const RETENTION = [2, 3, 5, 8, 15, 30, 60];

const W = 600;
const LEFT = 132;
const RIGHT = 592; // the live edge
const WINDOW = 18; // groups across the timeline
const PX = (RIGHT - LEFT) / WINDOW;
const ROW_H = 20;
const PUB_Y = 22;
const RELAY_Y = PUB_Y + ROW_H + 30;
const VIEW_Y = RELAY_Y + ROW_H + 26;
const VIEW_GAP = 8;
const H = VIEW_Y + VIEWERS.length * (ROW_H + VIEW_GAP) + 2;
const PRESEED = WINDOW + 2;

const CLOCK: Record<Clock, string> = { timestamp: "ts", arrival: "arr" };

const secs = (s: number) => (s < 1 && s > 0 ? `${s * 1000} ms` : `${s} s`);

export default function MaxAgeDiagram() {
	const sim = new Sim(
		VIEWERS.map((v) => ({ ...v })),
		5,
	);
	const [frame, redraw] = createSignal(undefined, { equals: false });
	const [news, setNews] = createSignal("");
	const id = createUniqueId();
	const tick = (dt: number) => {
		sim.step(dt);
		redraw();
	};
	advance(PRESEED, tick);

	let root!: HTMLDivElement;
	let clock: ReturnType<typeof animate> | undefined;
	onMount(() => {
		clock = animate(root, tick);
		onCleanup(() => clock?.stop());
	});

	// With motion paused, apply a change at the current time (a zero step re-judges every pending group under the new
	// budgets), then play it out so its effect shows.
	const settle = (seconds = 0) => {
		if (!clock?.live()) {
			sim.step(0);
			advance(seconds, (dt) => sim.step(dt));
		}
		redraw();
	};

	const view = createMemo(() => {
		frame();
		const from = sim.t - WINDOW - 1;
		const groups = sim.groups
			.filter((g) => g.sequence * GROUP > from)
			.map((g) => ({
				sequence: g.sequence,
				x: RIGHT - (sim.t - g.sequence * GROUP) * PX,
				produced: Math.min(1, Math.max(0, sim.t - g.sequence * GROUP) / GROUP),
				sent: g.sent / GROUP,
				evicted: g.evicted,
				overdue: overdue(g.sequence, sim.t),
				fates: g.fates.map((f) => ({ ...f })),
			}));
		return {
			groups,
			congested: sim.congested(),
			upstream: sim.upstream(),
			retention: sim.retention,
			budgets: sim.viewers.map((v) => v.maxAge),
		};
	});

	const summary = (i: number) => {
		// Skips counted per hop and clock, in a fixed order.
		const skipped = new Map(["ts", "arr", "upstream ts", "upstream arr"].map((k) => [k, 0]));
		let late = 0;
		let waiting = 0;
		let lost = 0;
		for (const g of view().groups) {
			const f = g.fates[i];
			if (f.state === "skipped") {
				const key = `${f.hop === "publisher" ? "upstream " : ""}${CLOCK[f.clock]}`;
				skipped.set(key, (skipped.get(key) ?? 0) + 1);
			} else if (f.state === "done" && f.late) late++;
			else if (f.state === "pending" && g.overdue) waiting++;
			else if (f.state === "lost") lost++;
		}
		const parts = [];
		const clocks = [...skipped].filter(([, n]) => n > 0);
		if (clocks.length) {
			const total = clocks.reduce((sum, [, n]) => sum + n, 0);
			parts.push(`skipped ${total} (${clocks.map(([k, n]) => `${n} ${k}`).join(", ")})`);
		}
		if (late) parts.push(`${late} late`);
		if (waiting) parts.push(`${waiting} waiting`);
		if (lost) parts.push(`${lost} gone upstream`);
		return parts.length ? parts.join(" · ") : "all on time";
	};

	const label =
		"A publisher sends one broadcast through a relay to three viewers: an operator on a call with a half-second max age, a couch viewer with four seconds, and an archive recorder with thirty. The relay asks the publisher for the widest budget, so each group is uploaded once. Congesting the uplink builds a backlog: the operator skips to the newest group, the couch viewer takes what is under four seconds old, and the recorder backfills everything the publisher still kept.";

	return (
		<Figure
			label={label}
			controls={
				<>
					<Button
						disabled={view().congested}
						onClick={() => {
							sim.congest();
							setNews(
								`The uplink drops to ${CONGESTED}× real time for ${CONGESTION} s. The live group still goes first; older groups wait, and each viewer's budget decides what it gives up.`,
							);
							settle(CONGESTION + 4);
						}}
					>
						{view().congested ? "Congested…" : "Trigger congestion"}
					</Button>
					<Slider
						label="publisher max age"
						min={0}
						max={RETENTION.length - 1}
						step={1}
						value={RETENTION.indexOf(view().retention)}
						text={secs(view().retention)}
						onInput={(i) => {
							sim.retention = RETENTION[i];
							setNews(`The publisher now keeps superseded groups for ${secs(RETENTION[i])}.`);
							settle();
						}}
					/>
					<span class="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
						<Swatch color={COLOR.green}>on time</Swatch>
						<Swatch color={COLOR.sky}>late</Swatch>
						<Swatch color={COLOR.red} outline>
							skipped
						</Swatch>
						<Swatch color={COLOR.amber} hatch>
							gone upstream
						</Swatch>
					</span>
					<p class="min-h-5 w-full text-xs text-ink-3" aria-live="polite">
						{news()}
					</p>
				</>
			}
		>
			<div ref={root}>
				<svg viewBox={`0 0 ${W} ${H}`} class="block w-full" aria-hidden="true">
					<defs>
						<pattern id={`${id}-gone`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
							<rect width="5" height="5" fill="rgba(245, 158, 11, 0.12)" />
							<rect width="1.5" height="5" fill={COLOR.amber} />
						</pattern>
						<clipPath id={`${id}-clip`}>
							<rect x={LEFT} y={0} width={RIGHT - LEFT + 2} height={H} />
						</clipPath>
					</defs>

					<Gutter y={PUB_Y} title="publisher" subtitle={`keeps ${secs(view().retention)}`} />
					<Gutter y={RELAY_Y} title="relay" subtitle="one upstream sub" />

					{/* The uplink, and what the relay asked for on it. */}
					<line
						x1={LEFT}
						x2={RIGHT}
						y1={PUB_Y + ROW_H + 15}
						y2={PUB_Y + ROW_H + 15}
						stroke={view().congested ? COLOR.red : COLOR.line}
						stroke-dasharray="2 4"
					/>
					<text
						x={LEFT}
						y={PUB_Y + ROW_H + 11}
						fill={view().congested ? COLOR.red : COLOR.dim}
						font-size="9.5"
						font-family={MONO}
					>
						{view().congested
							? `UPLINK CONGESTED · ${CONGESTED}× REAL TIME`
							: `UPLINK · ${NORMAL}× HEADROOM · EACH GROUP SENT ONCE`}
					</text>
					<text x={RIGHT} y={PUB_Y + ROW_H + 11} text-anchor="end" fill={COLOR.dim} font-size="9.5" font-family={MONO}>
						{`ASKS MAX AGE ${secs(view().upstream).toUpperCase()} (WIDEST)`}
					</text>
					<line
						x1={LEFT}
						x2={RIGHT}
						y1={RELAY_Y + ROW_H + 13}
						y2={RELAY_Y + ROW_H + 13}
						stroke={COLOR.line}
						stroke-dasharray="2 4"
					/>

					<For each={VIEWERS}>
						{(v, i) => (
							<Gutter
								y={VIEW_Y + i() * (ROW_H + VIEW_GAP)}
								title={v.name}
								subtitle={`max age ${secs(view().budgets[i()])}`}
							/>
						)}
					</For>

					<g clip-path={`url(#${id}-clip)`}>
						<Index each={view().groups}>
							{(g) => (
								<g>
									{/* Publisher: what it has made, hatched once evicted from its cache. */}
									<Cell x={g().x} y={PUB_Y} fill={0} />
									<Show
										when={g().evicted}
										fallback={<Cell x={g().x} y={PUB_Y} fill={g().produced} color="rgba(34, 197, 94, 0.35)" />}
									>
										<Cell x={g().x} y={PUB_Y} fill={1} color={`url(#${id}-gone)`} />
									</Show>

									<Cell x={g().x} y={RELAY_Y} fill={0} />
									<Cell x={g().x} y={RELAY_Y} fill={g().sent} color={COLOR.neutral} />

									<Index each={g().fates}>
										{(f, i) => (
											<Fated x={g().x} y={VIEW_Y + i * (ROW_H + VIEW_GAP)} fate={f()} gone={`url(#${id}-gone)`} />
										)}
									</Index>
								</g>
							)}
						</Index>
					</g>
					<line x1={RIGHT} x2={RIGHT} y1={PUB_Y - 6} y2={H} stroke={COLOR.green} stroke-width="1.5" />
					<text x={RIGHT} y={PUB_Y - 9} text-anchor="end" fill={COLOR.green} font-size="9.5" font-family={MONO}>
						LIVE
					</text>
				</svg>

				<ul class="mt-3 grid gap-2 sm:grid-cols-3" aria-label="Viewers">
					<For each={VIEWERS}>
						{(v, i) => (
							<li class="flex flex-col gap-1 rounded-lg bg-surface-2/60 px-2.5 py-2 text-sm">
								<span class="font-medium text-ink">{v.name}</span>
								<Slider
									label="max age"
									min={0}
									max={AGES.length - 1}
									step={1}
									value={AGES.indexOf(view().budgets[i()])}
									text={secs(view().budgets[i()])}
									onInput={(n) => {
										sim.viewers[i()].maxAge = AGES[n];
										setNews(
											`${v.name} now drops superseded groups ${secs(AGES[n])} behind; the relay asks upstream for ${secs(sim.upstream())}, the widest budget.`,
										);
										settle();
									}}
								/>
								<span class="font-mono text-xs text-ink-3">{summary(i())}</span>
							</li>
						)}
					</For>
				</ul>
			</div>
		</Figure>
	);
}

function Gutter(props: { y: number; title: string; subtitle: string }) {
	return (
		<g>
			<text x={0} y={props.y + 8} fill={COLOR.text} font-size="11.5" font-weight="600">
				{props.title}
			</text>
			<text x={0} y={props.y + 20} fill={COLOR.neutral} font-size="9.5" font-family={MONO}>
				{props.subtitle}
			</text>
		</g>
	);
}

// One group's slot in a row, filled left to right as `fill` goes from 0 to 1; 0 draws the empty outline.
function Cell(props: { x: number; y: number; fill: number; color?: string }) {
	return (
		<rect
			x={props.x + 1}
			y={props.y}
			width={Math.max(0, (PX - 2) * (props.color ? props.fill : 1))}
			height={ROW_H}
			rx="3"
			fill={props.color ?? COLOR.track}
			stroke={props.color ? "none" : COLOR.line}
			stroke-width="0.75"
		/>
	);
}

function Fated(props: { x: number; y: number; fate: Fate; gone: string }) {
	const look = (): { fill: number; color?: string; clock?: string } => {
		const f = props.fate;
		switch (f.state) {
			case "pending":
				return { fill: f.received / GROUP, color: "rgba(34, 197, 94, 0.35)" };
			case "done":
				return { fill: 1, color: f.late ? COLOR.sky : COLOR.green };
			case "lost":
				return { fill: 1, color: props.gone };
			case "skipped":
				// An arrow marks a skip the publisher decided, on its own clock, before the relay had the group.
				return { fill: 0, clock: `${f.hop === "publisher" ? "↑" : ""}${CLOCK[f.clock]}` };
		}
	};
	return (
		<g>
			<Cell x={props.x} y={props.y} fill={0} />
			<Show when={look().color}>{(color) => <Cell x={props.x} y={props.y} fill={look().fill} color={color()} />}</Show>
			<Show when={look().clock}>
				{(clock) => (
					<>
						<rect
							x={props.x + 1.5}
							y={props.y + 0.5}
							width={PX - 3}
							height={ROW_H - 1}
							rx="3"
							fill="none"
							stroke={COLOR.red}
							stroke-dasharray="3 2"
						/>
						<text
							x={props.x + PX / 2}
							y={props.y + 13.5}
							text-anchor="middle"
							fill={COLOR.red}
							font-size="8"
							font-family={MONO}
						>
							{clock()}
						</text>
					</>
				)}
			</Show>
		</g>
	);
}
