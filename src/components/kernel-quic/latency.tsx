// Every video frame's latency through a bottleneck that drops from 6 to 2 Mbit/s and back, one row per stack.
import { createSignal, For, Show } from "solid-js";
import { Figure } from "../rind/chart";
import data from "./data/latency.json";
import "./latency.css";

type Frame = [number, number | null]; // capture time in seconds, latency in ms or null when never delivered

// Orange, blue, aqua: validated all-pairs against the frame's #0f172a (CVD ΔE ≥ 12.8, normal ≥ 19.4, ≥ 3:1).
const COLORS = ["#e76624", "#338ced", "#00a888"];
const SERIES = data.series.map((s, i) => ({ ...s, frames: s.frames as Frame[], color: COLORS[i] }));

const W = 720;
const LEFT = 52;
const RIGHT = 12;
const ROW = 96; // plot height per stack
const LANE = 10; // the dropped-frame lane under each plot
const GAP = 34; // room for each row's label
const AXIS = 28;
const H = SERIES.length * (GAP + ROW + LANE) + AXIS;
const SECONDS = 30;
const MIN_MS = 10;
const MAX_MS = 5000;
const DEADLINE_MS = 150;
const DIP = [10, 20]; // when the bottleneck runs at 2 Mbit/s

const x = (s: number) => LEFT + (s / SECONDS) * (W - LEFT - RIGHT);
const y = (ms: number) => {
	const f = Math.log(Math.min(Math.max(ms, MIN_MS), MAX_MS) / MIN_MS) / Math.log(MAX_MS / MIN_MS);
	return ROW * (1 - f);
};
const top = (i: number) => i * (GAP + ROW + LANE) + GAP;

// One 2px path, broken wherever a frame was never delivered.
function path(frames: Frame[]) {
	let d = "";
	let pen = false;
	for (const [t, ms] of frames) {
		if (ms === null) {
			pen = false;
			continue;
		}
		d += `${pen ? "L" : "M"}${x(t).toFixed(1)} ${y(ms).toFixed(1)}`;
		pen = true;
	}
	return d;
}

const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const pct = (v: number) => `${Math.round(v * 100)}%`;

const table = {
	head: ["Stack", "Phase", "p50 latency", "Within 150 ms", "Delivered"],
	rows: SERIES.flatMap((s) =>
		(["6 Mbit/s", "2 Mbit/s", "recovery"] as const).map((phase) => {
			const st = s.stats[phase];
			return [s.label, phase, ms(st.p50_ms), pct(st.on_time_150ms), pct(st.delivered)];
		}),
	),
};

const source = (
	<>
		4 Mbit/s of 30 fps video in 1 s groups, one QUIC stream each, through 20 ms each way and a 750 kB bottleneck queue
		running 6, 2, then 6 Mbit/s. Every sender resets groups older than 1.5 s. The spike each second is a keyframe, eight
		times the size of the other frames. The plot is one run per stack, the one with the median recovery latency; the
		table is the median of {data.source.reps} runs. Measured with{" "}
		<a href="https://github.com/moq-dev/moq/pull/10356">bench/kernel-quic</a> at{" "}
		<a href={`https://github.com/moq-dev/moq/commit/${data.source.commit}`}>{data.source.commit}</a>: Linux QUIC is
		lxin/quic a944c26 on kernel 7.3.5, in a VM.
	</>
);

export default function Latency() {
	const [hover, setHover] = createSignal<number | null>(null); // capture time under the pointer
	let svg: SVGSVGElement | undefined;

	const move = (e: PointerEvent) => {
		if (!svg) return;
		const box = svg.getBoundingClientRect();
		const px = ((e.clientX - box.left) / box.width) * W;
		const t = ((px - LEFT) / (W - LEFT - RIGHT)) * SECONDS;
		setHover(t >= 0 && t <= SECONDS ? t : null);
	};
	// The frame captured nearest `t`, from frames sorted by capture time.
	const nearest = (frames: Frame[], t: number) =>
		frames.reduce((best, f) => (Math.abs(f[0] - t) < Math.abs(best[0] - t) ? f : best));

	return (
		<Figure
			kicker="Frame latency"
			label="Latency of every video frame over time, per QUIC stack"
			table={table}
			source={source}
		>
			<div class="kq-latency">
				<svg
					ref={svg}
					viewBox={`0 0 ${W} ${H}`}
					role="img"
					aria-label="Frame latency over 30 seconds for Linux QUIC, kuic with Cubic, and kuic with BBR3"
					onPointerMove={move}
					onPointerLeave={() => setHover(null)}
				>
					<For each={SERIES}>
						{(s, i) => (
							<g transform={`translate(0 ${top(i())})`}>
								<text class="row-label" x={LEFT} y={-12}>
									<tspan class="swatch" fill={s.color}>
										━
									</tspan>{" "}
									{s.label}
									<tspan class="stat">
										{"  "}recovery p50 {ms(s.stats.recovery.p50_ms)}, {pct(s.stats.recovery.on_time_150ms)} within 150
										ms
									</tspan>
								</text>
								<rect class="dip" x={x(DIP[0])} y={0} width={x(DIP[1]) - x(DIP[0])} height={ROW + LANE} />
								<Show when={i() === 0}>
									<text class="dip-label" x={(x(DIP[0]) + x(DIP[1])) / 2} y={11}>
										2 Mbit/s
									</text>
								</Show>
								<For each={[100, 1000]}>
									{(tick) => (
										<>
											<line class="grid" x1={LEFT} x2={W - RIGHT} y1={y(tick)} y2={y(tick)} />
											<text class="tick" x={LEFT - 6} y={y(tick) + 4}>
												{ms(tick)}
											</text>
										</>
									)}
								</For>
								<line class="deadline" x1={LEFT} x2={W - RIGHT} y1={y(DEADLINE_MS)} y2={y(DEADLINE_MS)} />
								<text class="deadline-label" x={W - RIGHT - 2} y={y(DEADLINE_MS) - 4}>
									150 ms
								</text>
								<path class="series" d={path(s.frames)} stroke={s.color} />
								<For each={s.frames.filter((f) => f[1] === null)}>
									{(f) => <line class="dropped" x1={x(f[0])} x2={x(f[0])} y1={ROW + 3} y2={ROW + LANE} />}
								</For>
								<text class="tick" x={LEFT - 6} y={ROW + LANE}>
									lost
								</text>
							</g>
						)}
					</For>
					<g transform={`translate(0 ${H - AXIS + 16})`}>
						<For each={[0, 5, 10, 15, 20, 25, 30]}>
							{(s) => (
								<text class="tick axis" x={x(s)} y={0}>
									{s} s
								</text>
							)}
						</For>
					</g>
					<Show when={hover()}>{(t) => <line class="crosshair" x1={x(t())} x2={x(t())} y1={GAP} y2={H - AXIS} />}</Show>
				</svg>
				<Show when={hover()}>
					{(t) => (
						<div class="tip" style={{ left: `${(x(t()) / W) * 100}%` }}>
							<div class="tip-time">captured at {t().toFixed(1)} s</div>
							<For each={SERIES}>
								{(s) => {
									const f = () => nearest(s.frames, t());
									return (
										<div>
											<span class="swatch" style={{ background: s.color }} />
											{s.label}: <b>{f()[1] === null ? "lost" : ms(f()[1] as number)}</b>
										</div>
									);
								}}
							</For>
						</div>
					)}
				</Show>
			</div>
		</Figure>
	);
}
