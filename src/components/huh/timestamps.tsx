// Section 7: one moment, asked of five tracks whose groups never line up. Each answers with its own group, and every
// picture agrees because they all decode up to the same timestamp.
import { createSignal, createUniqueId, For, onCleanup, onMount } from "solid-js";
import { Canvas } from "./canvas";
import { animate } from "./clock";
import { Feed } from "./feed";
import { TRACKS, type Track } from "./feeds";
import { groupAt, groupsBetween } from "./flight";
import { COLOR, Figure, MONO } from "./ui";

const ROWS = TRACKS.toReversed();
const FROM = 240_000; // milliseconds at the left edge
const SPAN = 12_000;
const LAST = FROM + SPAN - 100;
const STEP = 50;

export default function TimestampsDiagram() {
	const [at, setAt] = createSignal(FROM + 4_500);
	const [held, setHeld] = createSignal(false); // it plays by itself until someone takes over
	const id = createUniqueId();

	let root!: HTMLDivElement;
	onMount(() => {
		const clock = animate(root, (dt) => {
			if (!held()) setAt((t) => FROM + ((t - FROM + dt * 1000) % (SPAN - 100)));
		});
		onCleanup(() => clock.stop());
	});
	const seek = (ms: number) => {
		setHeld(true);
		setAt(Math.min(LAST, Math.max(FROM, Math.round(ms / STEP) * STEP)));
	};
	const shown = () => Math.round(at() / STEP) * STEP;

	return (
		<Figure label="Twelve seconds of the drone's five tracks on one timeline. Each track starts groups at its own times, so no two line up. Asking for one timestamp finds a different group on each track, and every picture shows that same moment.">
			<div ref={root}>
				<div class="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
					<p class="font-mono text-sm text-ink-3">
						SUBSCRIBE start = <span class="font-bold text-accent-ink">Time({shown()})</span>
					</p>
					<p id={`${id}-hint`} class="text-sm text-ink-3">
						Drag anywhere on the timeline.
					</p>
				</div>
				<div class="relative rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-green-500">
					<ul class="flex flex-col gap-2">
						<For each={ROWS}>
							{(track) => {
								const group = () => groupAt(track.groups, at());
								return (
									<li class="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
										<div class="relative overflow-hidden rounded-lg border border-line-strong">
											<Feed track={track} at={at() / 1000} />
										</div>
										<div class="min-w-0">
											<p class="mb-1 flex justify-between gap-2 font-mono text-[0.7rem] sm:text-xs">
												<span style={{ color: track.color }}>{track.name}</span>
												<span class="text-ink-3">
													group <span class="text-ink">{group().start}</span>
												</span>
											</p>
											<Canvas class="h-8 sm:h-10" draw={(c, w, h) => lane(c, w, h, track, at())} />
										</div>
									</li>
								);
							}}
						</For>
					</ul>
					{/* The lanes' own column, so the native slider and its pointer line up with what's drawn. */}
					<div class="absolute inset-y-0 right-0 left-[calc(6.5rem+0.75rem)] sm:left-[calc(9.5rem+0.75rem)]">
						<span
							class="pointer-events-none absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-accent"
							style={{ left: `${((at() - FROM) / SPAN) * 100}%` }}
						/>
						<input
							type="range"
							class="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
							aria-label="Timestamp to start from"
							aria-describedby={`${id}-hint`}
							aria-valuetext={`${(shown() / 1000).toFixed(2)} seconds`}
							min={FROM}
							max={FROM + SPAN}
							step={STEP}
							value={shown()}
							onInput={(e) => seek(e.currentTarget.valueAsNumber)}
						/>
					</div>
				</div>
			</div>
		</Figure>
	);
}

// One track's groups, with the one holding `at` lit up as far as the viewer has to decode.
function lane(c: CanvasRenderingContext2D, w: number, h: number, track: Track, at: number) {
	const x = (ms: number) => ((ms - FROM) / SPAN) * w;
	c.font = `500 11px ${MONO}`;
	c.textBaseline = "middle";
	for (const g of groupsBetween(track.groups, FROM, FROM + SPAN)) {
		const from = x(Math.max(FROM, g.start)) + 1;
		const width = x(Math.min(FROM + SPAN, g.end)) - from - 1;
		const hit = at >= g.start && at < g.end;
		c.fillStyle = hit ? `${track.color}40` : COLOR.track;
		c.beginPath();
		c.roundRect(from, 0, width, h, 4);
		c.fill();
		if (hit) {
			c.fillStyle = track.color;
			c.globalAlpha = 0.55;
			c.fillRect(from, 0, x(at) - from, h);
			c.globalAlpha = 1;
		}
		c.fillStyle = track.color;
		c.globalAlpha = hit ? 1 : 0.6;
		if (g.start >= FROM) c.fillRect(from, 0, 3, h);
		c.globalAlpha = 1;
		const text = String(g.start);
		if (width < c.measureText(text).width + 14) continue;
		c.fillStyle = hit ? COLOR.text : COLOR.dim;
		c.fillText(text, from + 9, h / 2 + 1);
	}
}
