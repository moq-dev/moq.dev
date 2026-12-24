// Section 2: the drone's five tracks sharing one link, ranked. Congest it and the lowest rank freezes first; rerank
// them, or drag a playhead back to where the missing media has been refilled.
import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js";
import { Canvas, hatch } from "./canvas";
import { advance as advanceClock, animate } from "./clock";
import { Feed } from "./feed";
import { rate, TRACKS } from "./feeds";
import { groupsBetween } from "./flight";
import { advance, congest, type Flow, HISTORY, move, open, STEP, sample, schedule } from "./link";
import { Button, COLOR, Figure, Swatch } from "./ui";

const DEMAND = TRACKS.reduce((sum, t) => sum + t.kbps, 0);
const seconds = (ms: number | undefined) => (ms === undefined ? undefined : ms / 1000);
const PAUSED = 3; // seconds to jump ahead after a control while motion is paused

export default function CongestionDiagram() {
	const link = open(TRACKS);
	const [frame, redraw] = createSignal(undefined, { equals: false });
	const [order, setOrder] = createSignal<readonly Flow[]>([...link.flows]);
	const [news, setNews] = createSignal("The link fits all five tracks, so they're all live.");

	let carry = 0;
	const tick = (dt: number) => {
		for (carry += dt * 1000; carry >= STEP; carry -= STEP) advance(link);
		redraw();
	};
	let root!: HTMLDivElement;
	let clock: ReturnType<typeof animate> | undefined;
	onMount(() => {
		clock = animate(root, tick);
		onCleanup(() => clock?.stop());
	});
	const changed = () => {
		if (clock?.live()) redraw();
		else advanceClock(PAUSED, tick);
	};

	const now = createMemo(() => {
		frame();
		return { ...schedule(link), t: link.now };
	});
	const short = () => now().total < DEMAND - 1;

	const rank = (i: number, by: -1 | 1, button: HTMLElement) => {
		const { name } = link.flows[i].track;
		move(link, i, by);
		setOrder([...link.flows]);
		setNews(`${name} is now priority ${i + by + 1} of ${TRACKS.length}.`);
		changed();
		// Moving the card takes focus off its button, so put it back.
		button.focus();
	};

	return (
		<Figure
			label="Five tracks from one drone share a link, ranked by priority: telemetry, the scout's findings, lidar, thermal, then the camera. Congesting the link freezes the lowest priority first and leaves the rest live. When it clears, the missing media is refilled in the background."
			news={news()}
			controls={
				<>
					<Button
						primary
						onClick={() => {
							congest(link);
							setNews("The link halves for four seconds, then recovers. Press again to halve it further.");
							changed();
						}}
					>
						Congest
					</Button>
					<span class="flex flex-wrap items-center gap-x-4 gap-y-1">
						<span class="text-xs text-ink-3">Arrows change the priority. Drag a playhead to add delay.</span>{" "}
						<Swatch color={COLOR.red} hatch>
							not delivered yet
						</Swatch>
					</span>
				</>
			}
		>
			<div ref={root}>
				<LinkBar flows={order()} rates={now().rates} total={now().total} short={short()} />
				<ol
					class="mt-5 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5"
					aria-label="Tracks, highest priority first"
				>
					<For each={order()}>
						{(flow, i) => {
							// `flow` mutates in place, so read it again every frame.
							const at = () => sample(flow, now().t, now().t - flow.wait);
							const late = () => at() !== now().t - flow.wait;
							const got = () => now().rates[i()] ?? 0;
							const name = flow.track.name;
							return (
								<li class="min-w-0">
									<div
										class="overflow-hidden rounded-xl border bg-bg transition-colors"
										classList={{ "border-red-500/80": late(), "border-line-strong": !late() }}
									>
										<div class="flex items-center gap-1.5 px-2 py-1 font-mono text-xs">
											<span
												class="grid size-5 shrink-0 place-items-center rounded font-bold"
												style={{ color: flow.track.color, background: `${flow.track.color}2b` }}
											>
												{i() + 1}
											</span>{" "}
											<span class="truncate" style={{ color: flow.track.color }}>
												{name}
											</span>
											<span class="ml-auto flex">
												<For each={[-1, 1] as const}>
													{(by) => (
														<button
															type="button"
															class="grid size-6 place-items-center rounded text-ink-3 hover:bg-tint hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-25"
															aria-label={`${by < 0 ? "Raise" : "Lower"} ${name}'s priority`}
															aria-disabled={i() + by < 0 || i() + by >= TRACKS.length}
															onClick={(e) => {
																if (i() + by >= 0 && i() + by < TRACKS.length) rank(i(), by, e.currentTarget);
															}}
														>
															{by < 0 ? "‹" : "›"}
														</button>
													)}
												</For>
											</span>
										</div>
										<Feed track={flow.track} at={seconds(at())} class={late() ? "opacity-60" : ""} />
									</div>
									<Buffer flow={flow} now={now().t} onDelay={() => redraw()} />
									<p class="mt-1.5 flex justify-between font-mono text-[0.7rem]">
										<span classList={{ "text-red-400": late(), "text-ink-3": !late() }}>
											{late() ? "frozen" : "live"}
										</span>{" "}
										<span
											class={
												got() < flow.track.kbps - 1
													? "text-red-400"
													: got() > flow.track.kbps + 1
														? "text-accent-ink"
														: "text-ink-3"
											}
										>
											{rate(got())}
										</span>
									</p>
								</li>
							);
						}}
					</For>
				</ol>
			</div>
		</Figure>
	);
}

// The last HISTORY of one track: its groups, the media still missing, and a playhead to drag.
function Buffer(props: { flow: Flow; now: number; onDelay: () => void }) {
	const at = () => {
		props.now; // the flow mutates in place, so read it again every frame
		return (HISTORY - props.flow.wait) / HISTORY;
	};
	return (
		<div class="relative mx-1 mt-3 rounded has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-green-500">
			<Canvas
				class="h-2.5"
				draw={(c, w, h) => {
					const { flow, now } = props;
					const x = (ms: number) => ((ms - (now - HISTORY)) / HISTORY) * w;
					c.fillStyle = `${flow.track.color}cc`;
					for (const g of groupsBetween(flow.track.groups, now - HISTORY, now)) {
						const from = Math.max(0, x(g.start));
						c.fillRect(from, 0, Math.max(0, Math.min(w, x(g.end)) - from - 1), h);
					}
					for (const g of flow.gaps) {
						c.clearRect(x(g.from), 0, x(g.to) - x(g.from), h);
						hatch(c, x(g.from), 0, x(g.to) - x(g.from), h, COLOR.red);
					}
				}}
			/>
			<span
				class="pointer-events-none absolute -inset-y-1.5 w-1 -translate-x-1/2 rounded-full bg-ink shadow-[0_0_0_2px_var(--color-surface)]"
				style={{ left: `${at() * 100}%` }}
			/>
			<input
				type="range"
				class="absolute -inset-x-2 -inset-y-3 h-[calc(100%+1.5rem)] w-[calc(100%+1rem)] cursor-ew-resize opacity-0"
				aria-label={`${props.flow.track.name} playback delay`}
				aria-valuetext={`${props.flow.wait} ms behind live`}
				min={-HISTORY + 100}
				max={0}
				step={50}
				value={-props.flow.wait}
				onInput={(e) => {
					props.flow.wait = -e.currentTarget.valueAsNumber;
					props.onDelay();
				}}
			/>
		</div>
	);
}

// What the link is carrying of what the tracks need, filled in priority order.
function LinkBar(props: { flows: readonly Flow[]; rates: readonly number[]; total: number; short: boolean }) {
	return (
		<div>
			<div class="mb-1.5 flex items-baseline justify-between gap-3">
				<span class="label">sent</span>{" "}
				<span class="font-mono text-sm" classList={{ "text-red-400": props.short, "text-accent-ink": !props.short }}>
					{rate(props.total)}
					<span class="text-ink-3"> of {rate(DEMAND)} live</span>
				</span>
			</div>
			<Canvas
				class="h-6 overflow-hidden rounded-md"
				draw={(c, w, h) => {
					let x = 0;
					props.flows.forEach((f, i) => {
						const full = (f.track.kbps / DEMAND) * w;
						const got = Math.min(1, props.rates[i] / f.track.kbps) * full;
						c.fillStyle = f.track.color;
						c.fillRect(x, 0, Math.max(0, got - (got === full ? 1 : 0)), h);
						hatch(c, x + got, 0, full - got, h, COLOR.red);
						x += full;
					});
				}}
			/>
		</div>
	);
}
