// Section 8: one broadcast, one relay, three viewers with their own max age. Congest the uplink and each handles the
// backlog its own way, while the publisher still uploads every group once.
import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js";
import { type Fate, GROUP, overdue, Sim, type Viewer } from "./age";
import { Canvas, hatch } from "./canvas";
import { advance, animate } from "./clock";
import { Feed } from "./feed";
import { track } from "./feeds";
import { Button, COLOR, Figure, MONO, Slider, Swatch } from "./ui";

const CAMERA = track("camera");
const VIEWERS: Viewer[] = [
	{ name: "pilot", maxAge: 0.5 },
	{ name: "couch", maxAge: 4 },
	{ name: "recorder", maxAge: Number.POSITIVE_INFINITY },
];
const AGES = [0, 0.25, 0.5, 1, 2, 4, 8, Number.POSITIVE_INFINITY];
const RETENTION = [2, 3, 5, 8, 15, 30];
const DELAY = 0.15; // what a viewer plays behind live even with no max age
const WINDOW = 16; // seconds across the timeline
const PRESEED = WINDOW + 2;
const PLAYED_OUT = 14; // seconds that show a whole slowdown and its recovery, for when motion is paused
const FOOTAGE = 4;

const secs = (s: number) =>
	s === Number.POSITIVE_INFINITY ? "no limit" : s > 0 && s < 1 ? `${s * 1000} ms` : `${s} s`;

export default function MaxAgeDiagram() {
	const sim = new Sim(
		VIEWERS.map((v) => ({ ...v })),
		5,
	);
	const [frame, redraw] = createSignal(undefined, { equals: false });
	const [news, setNews] = createSignal("The uplink keeps up, so every viewer has every group.");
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

	// With motion paused, apply a change at the current time (a zero step re-judges every pending group), then play it out.
	const settle = (seconds = 0) => {
		if (!clock?.live()) {
			sim.step(0);
			advance(seconds, (dt) => sim.step(dt));
		}
		redraw();
	};

	const view = createMemo(() => {
		frame();
		return {
			t: sim.t,
			congested: sim.congested(),
			retention: sim.retention,
			upstream: sim.upstream(),
			budgets: sim.viewers.map((v) => v.maxAge),
			shown: sim.viewers.map((v, i) => shown(sim, i, v.maxAge)),
			counts: sim.viewers.map((_, i) => tally(sim, i)),
		};
	});

	return (
		<Figure
			label="A publisher sends one camera through a relay to three viewers: a pilot with a half-second max age, someone on a couch with four seconds, and a recorder with no limit. Congesting the uplink builds a backlog: the pilot skips to the newest group, the couch takes what is under four seconds old, and the recorder backfills everything the publisher still kept."
			news={news()}
			controls={
				<>
					<Button
						primary
						disabled={view().congested}
						onClick={() => {
							sim.congest();
							setNews(
								"The uplink falls below real time for ten seconds. The newest group still goes first, and older ones wait.",
							);
							settle(PLAYED_OUT);
						}}
					>
						{view().congested ? "Congested…" : "Congest"}
					</Button>
					<Slider
						class="w-full sm:w-96"
						label="publisher max age"
						min={0}
						max={RETENTION.length - 1}
						step={1}
						value={RETENTION.indexOf(view().retention)}
						text={secs(view().retention)}
						onInput={(i) => {
							sim.retention = RETENTION[i];
							setNews(`The publisher now keeps old groups for ${secs(RETENTION[i])}.`);
							settle();
						}}
					/>
					<span class="flex flex-wrap items-center gap-x-3 gap-y-1 lg:ml-auto">
						<Swatch color={COLOR.green}>on time</Swatch>
						<Swatch color={COLOR.sky}>late</Swatch>
						<Swatch color={COLOR.red} hatch>
							skipped
						</Swatch>
						<Swatch color={COLOR.amber} hatch>
							publisher dropped it
						</Swatch>
					</span>
				</>
			}
		>
			<div ref={root}>
				<div class="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[13rem_minmax(0,1fr)]">
					<p class="text-sm">
						<span class="font-semibold text-ink">publisher</span>
						<span class="ml-2 font-mono text-xs text-ink-3 sm:ml-0 sm:block">keeps {secs(view().retention)}</span>
					</p>
					<Canvas
						class="h-9"
						draw={(c, w, h) => {
							frame();
							publisher(c, w, h, sim);
						}}
					/>
				</div>
				<p
					class="my-3 border-y border-dashed py-2 text-center font-mono text-xs transition-colors"
					classList={{
						"border-red-500 text-red-400": view().congested,
						"border-line-strong text-ink-3": !view().congested,
					}}
				>
					{view().congested ? "uplink congested" : "uplink clear"} · the relay asks once, for the widest budget:{" "}
					{secs(view().upstream)}
				</p>
				<ul class="flex flex-col gap-4">
					<For each={VIEWERS}>
						{(v, i) => (
							<li class="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[13rem_minmax(0,1fr)]">
								<div class="grid grid-cols-[8rem_1fr] items-center gap-3 sm:block">
									<div class="overflow-hidden rounded-lg border border-line-strong">
										<Feed track={CAMERA} at={FOOTAGE + view().shown[i()]} />
									</div>
									<p class="text-sm sm:hidden">
										<span class="font-semibold text-ink">{v.name}</span>
										<span class="block font-mono text-xs text-ink-3">
											{(view().t - view().shown[i()]).toFixed(1)} s behind
										</span>
									</p>
								</div>
								<div class="min-w-0">
									<div class="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
										<p class="hidden text-sm sm:block">
											<span class="font-semibold text-ink">{v.name}</span>
											<span class="ml-2 font-mono text-xs text-ink-3">
												{(view().t - view().shown[i()]).toFixed(1)} s behind live
											</span>
										</p>
										<Slider
											class="w-full sm:w-72"
											label="max age"
											min={0}
											max={AGES.length - 1}
											step={1}
											value={AGES.indexOf(view().budgets[i()])}
											text={secs(view().budgets[i()])}
											onInput={(n) => {
												sim.viewers[i()].maxAge = AGES[n];
												setNews(
													`${v.name}'s max age is now ${secs(AGES[n])}. The relay asks upstream for ${secs(sim.upstream())}.`,
												);
												settle();
											}}
										/>
									</div>
									<Canvas class="h-9" draw={(c, w, h) => received(c, w, h, sim, i(), view().shown[i()])} />
									<p class="mt-1 font-mono text-xs text-ink-3">{view().counts[i()]}</p>
								</div>
							</li>
						)}
					</For>
				</ul>
			</div>
		</Figure>
	);
}

// The newest media second viewer `i` can show without reaching past its own delay: its budget, or the publisher's when
// it has no limit.
function shown(sim: Sim, i: number, maxAge: number): number {
	const want = sim.t - Math.max(DELAY, Math.min(maxAge, sim.retention));
	let best = 0;
	for (const g of sim.groups) {
		const start = g.sequence * GROUP;
		if (start > want) break;
		const fate = g.fates[i];
		const got = fate.state === "done" ? GROUP : fate.state === "pending" ? fate.received : 0;
		if (got > 0) best = Math.min(want, start + got);
	}
	return best;
}

function tally(sim: Sim, i: number): string {
	const n = { skipped: 0, late: 0, lost: 0, waiting: 0 };
	for (const g of sim.groups) {
		if (g.sequence * GROUP < sim.t - WINDOW) continue;
		const f = g.fates[i];
		if (f.state === "skipped") n.skipped++;
		else if (f.state === "lost") n.lost++;
		else if (f.state === "done" && f.late) n.late++;
		else if (f.state === "pending" && overdue(g.sequence, sim.t)) n.waiting++;
	}
	const parts = [
		n.skipped && `${n.skipped} skipped`,
		n.late && `${n.late} late`,
		n.waiting && `${n.waiting} waiting`,
		n.lost && `${n.lost} dropped by the publisher`,
	].filter(Boolean);
	return parts.length ? parts.join(" · ") : "every group on time";
}

function cells(w: number, sim: Sim) {
	const px = (w / WINDOW) * GROUP;
	return sim.groups
		.map((g) => ({ g, x: w - (sim.t - g.sequence * GROUP) * (w / WINDOW), px: px - 2 }))
		.filter((c) => c.x + px > 0);
}

function cell(c: CanvasRenderingContext2D, x: number, w: number, h: number, fill: string) {
	c.fillStyle = fill;
	c.beginPath();
	c.roundRect(x, 0, Math.max(0, w), h, 3);
	c.fill();
}

// Every group the publisher made, hatched once it's gone from its cache.
function publisher(c: CanvasRenderingContext2D, w: number, h: number, sim: Sim) {
	for (const { g, x, px } of cells(w, sim)) {
		if (g.evicted) {
			hatch(c, x, 0, px, h, COLOR.dim);
			continue;
		}
		cell(c, x, px * Math.min(1, sim.t / GROUP - g.sequence), h, COLOR.neutral);
		if (px < 34) continue;
		c.font = `600 10.5px ${MONO}`;
		c.textBaseline = "middle";
		c.fillStyle = "#0b1222";
		if (sim.t - g.sequence > 0.8) c.fillText(`${g.sequence + FOOTAGE} s`, x + 7, h / 2 + 1);
	}
}

function received(c: CanvasRenderingContext2D, w: number, h: number, sim: Sim, viewer: number, playhead: number) {
	const paint: Record<Fate["state"], string> = {
		pending: `${COLOR.green}77`,
		done: COLOR.green,
		skipped: COLOR.red,
		lost: COLOR.amber,
	};
	for (const { g, x, px } of cells(w, sim)) {
		const f = g.fates[viewer];
		cell(c, x, px, h, COLOR.track);
		if (f.state === "skipped" || f.state === "lost") hatch(c, x, 0, px, h, paint[f.state]);
		else if (f.state === "done") cell(c, x, px, h, f.late ? COLOR.sky : paint.done);
		else cell(c, x, px * (f.received / GROUP), h, paint.pending);
	}
	const at = w - (sim.t - playhead) * (w / WINDOW);
	c.fillStyle = COLOR.text;
	c.fillRect(Math.min(w - 3, Math.max(0, at - 1.5)), 0, 3, h);
}
