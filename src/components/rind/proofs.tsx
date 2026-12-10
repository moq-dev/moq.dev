// How rind's proofs grew, day by day since the first: lines of proof as a stacked area, and the
// operations verified.toml grades as a stacked step chart.
import { For } from "solid-js";
import { Figure, midscreen, reduced } from "./chart";
import json from "./data/proofs.json";

type Day = (typeof json.days)[number];
const days: Day[] = json.days;
const last = days[days.length - 1];

const commit = (sha: string) => <a href={`https://github.com/kixel-ai/rind/commit/${sha}`}>{sha.slice(0, 8)}</a>;
const thousands = (n: number) => `${Math.round(n / 1000)}k`;
const date = (iso: string) =>
	new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// The launch post, which the chart marks.
const LAUNCH = "2026-11-08";

// The plot's frame, in SVG units; it scales to the figure's width.
const W = 640;
const H = 240;
const PAD = { left: 44, right: 12, top: 12, bottom: 26 };

// Stacked series, bottom first.
interface Series {
	key: string;
	label: string;
	value: (d: Day) => number;
}

// Milestone vertical markers drawn on the timeline.
interface Mark {
	date: string;
	label: string;
	align?: "start" | "end";
}

// A stacked area or step chart of `series`, with y gridlines every `step`, and milestone markers.
function Stack(props: {
	series: Series[];
	step: number;
	format: (n: number) => string;
	steps?: boolean;
	marks?: Mark[];
}) {
	// A step chart gives each day its own width, so the last day shows; an area chart ends on the last day.
	const span = props.steps ? days.length : days.length - 1;
	const x = (i: number) => PAD.left + (i / span) * (W - PAD.left - PAD.right);
	const totals = days.map((d) => props.series.reduce((n, s) => n + s.value(d), 0));
	const max = Math.ceil(Math.max(...totals) / props.step) * props.step;
	const y = (v: number) => H - PAD.bottom - (v / max) * (H - PAD.top - PAD.bottom);
	const grid = Array.from({ length: max / props.step + 1 }, (_, i) => i * props.step);

	// Each band's top edge is the running total of the series up to it.
	const tops = props.series.map((_, k) =>
		days.map((d) => props.series.slice(0, k + 1).reduce((n, s) => n + s.value(d), 0)),
	);
	const edge = (ys: number[]) =>
		// A step holds each day's value across its width.
		ys.flatMap((v, i) => (props.steps ? [`${x(i)},${y(v)}`, `${x(i + 1)},${y(v)}`] : [`${x(i)},${y(v)}`]));
	const band = (k: number) => {
		const top = edge(tops[k]);
		const bottom = k ? edge(tops[k - 1]).reverse() : [`${x(span)},${y(0)}`, `${x(0)},${y(0)}`];
		return `M${[...top, ...bottom].join("L")}Z`;
	};

	const marks = (props.marks ?? [])
		.map((m) => ({ ...m, index: days.findIndex((d) => d.date === m.date) }))
		.filter((m) => m.index >= 0);
	let clip: SVGRectElement | undefined;
	// Refs run only in the browser, where matchMedia exists.
	const reveal = (el: SVGSVGElement) => {
		const show = () => {
			if (clip) clip.style.width = `${W}px`;
		};
		if (reduced()) show();
		else midscreen(el, show);
	};

	return (
		<svg class="growth" viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true" ref={reveal}>
			<defs>
				<clipPath id={`reveal-${props.series[0].key}`}>
					<rect ref={clip} class="reveal" x="0" y="0" height={H} style={{ width: "0px" }} />
				</clipPath>
			</defs>
			<For each={grid}>
				{(v) => (
					<>
						<line class="grid" x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} />
						<text class="tick" x={PAD.left - 6} y={y(v) + 4} text-anchor="end">
							{props.format(v)}
						</text>
					</>
				)}
			</For>
			<g clip-path={`url(#reveal-${props.series[0].key})`}>
				<For each={props.series}>{(s, k) => <path class={`band ${s.key}`} d={band(k())} />}</For>
			</g>
			<For each={marks}>
				{(m) => {
					const end = m.align === "end";
					return (
						<>
							<line class="mark" x1={x(m.index)} x2={x(m.index)} y1={PAD.top} y2={H - PAD.bottom} />
							<text class="tick" x={x(m.index) + (end ? -5 : 5)} y={PAD.top + 10} text-anchor={end ? "end" : "start"}>
								{m.label}
							</text>
						</>
					);
				}}
			</For>
			<text class="tick" x={x(0)} y={H - 8}>
				{date(days[0].date)}
			</text>
			<text class="tick" x={x(span)} y={H - 8} text-anchor="end">
				{date(last.date)}
			</text>
		</svg>
	);
}

function Key(props: { series: Series[] }) {
	return (
		<div class="key">
			<For each={props.series}>
				{(s) => (
					<span>
						<span class="trio">
							<i class={`swatch ${s.key}`} />
						</span>
						{s.label}
					</span>
				)}
			</For>
		</div>
	);
}

const LINES: Series[] = [
	{ key: "hol", label: "HOL Light, rind's own", value: (d) => d.hol },
	{ key: "lean", label: "Lean, rind's own", value: (d) => d.lean },
	{ key: "vendored", label: "Lean, vendored from upstream", value: (d) => d.vendored },
];

const PROOF_MARKS: Mark[] = [
	{ date: LAUNCH, label: "launch post" },
	{ date: "2026-11-17", label: "+vendored Lean" },
];

const CHECK_MARKS: Mark[] = [
	{ date: LAUNCH, label: "launch post" },
	{ date: "2026-12-07", label: "stricter grading", align: "end" },
];

// TODO(kixelated): every headline and kicker here is placeholder copy.
export default function Proofs() {
	const total = last.lean + last.hol + last.vendored;
	return (
		<Figure
			kicker="Lines of machine-checked proof"
			number={thousands(total)}
			headline={
				<>
					lines of proof
					<br />a month after launch
				</>
			}
			label={`rind's proofs grew from nothing on ${date(days[0].date)} to ${total.toLocaleString("en-US")} lines on ${date(last.date)}.`}
			table={{
				head: ["Day", "rind commit", "Lean (rind)", "Lean (vendored)", "HOL Light", "Theorems"],
				rows: days.map((d) => [d.date, d.rind.slice(0, 8), d.lean, d.vendored, d.hol, d.theorems]),
			}}
			source={
				<>
					rind's <code>proofs/</code> at the last commit of each day (UTC), through {commit(json.source.rind)}.
					Vendored: pyca/verified-garbage's and the Beneficial AI Foundation's curve25519-dalek proofs, which rind
					copies; it rebuilds the parts its own proofs import. Theorems count Lean <code>theorem</code> and{" "}
					<code>lemma</code> declarations.
				</>
			}
		>
			<Stack series={LINES} step={100_000} format={(n) => (n ? thousands(n) : "0")} marks={PROOF_MARKS} />
			<Key series={LINES} />
			<p class="fine">
				{last.theorems.toLocaleString("en-US")} Lean theorems as of {date(last.date)}.
			</p>
		</Figure>
	);
}

const MARKS: Series[] = [
	{ key: "full", label: "fully proven", value: (d) => d.verified.full },
	{ key: "assumed", label: "proven under a stated assumption", value: (d) => d.verified.assumed },
	{ key: "partial", label: "partly proven", value: (d) => d.verified.partial },
];

// The checkmarks over time, including the day rind split ✓ into ✓, ?, and ◐ and downgraded itself.
export function Checkmarks() {
	const total = (d: Day) => d.verified.full + d.verified.assumed + d.verified.partial;
	return (
		<Figure
			kicker="Proven operations × architectures"
			number={`${total(last)}`}
			headline={
				<>
					operations proven,
					<br />
					{last.verified.full} with no asterisk
				</>
			}
			label={`Operations rind proves, counted once per architecture: ${last.verified.full} fully, ${last.verified.assumed} under an assumption, ${last.verified.partial} partly, as of ${date(last.date)}.`}
			table={{
				head: ["Day", "✓", "?", "◐"],
				rows: days.map((d) => [d.date, d.verified.full, d.verified.assumed, d.verified.partial]),
			}}
			source={
				<>
					rind's <code>benchmarks/verified.toml</code> at the last commit of each day (UTC), through{" "}
					{commit(json.source.rind)}: its rind entries, as distinct operation and architecture pairs, by status. An
					entry can cover some of an architecture's CPUs only; the matrix shows which.
				</>
			}
		>
			<Stack series={MARKS} step={50} format={(n) => `${n}`} steps marks={CHECK_MARKS} />
			<Key series={MARKS} />
		</Figure>
	);
}
