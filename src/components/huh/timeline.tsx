// Section 3: one camera, two ways to send it over a link that can't keep up. The same bytes arrive either way; only the
// order, and what gets reset, differs.
import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js";
import { Canvas, hatch } from "./canvas";
import { advance, animate } from "./clock";
import { Feed } from "./feed";
import { rate, track } from "./feeds";
import { FPS, I_SIZE, type Policy, RATE, Sim } from "./groups";
import { COLOR, Figure, MONO, Slider, Swatch } from "./ui";

const CAMERA = track("camera");
const PRESEED = 9; // long enough for the two to have drifted apart on first paint
const SETTLE = 4; // seconds to jump ahead after a control while motion is paused
const WINDOW = 9; // seconds across the timeline
const FOOTAGE = 2;

const VIEWERS: { policy: Policy; name: string; detail: string }[] = [
	{ policy: "newest", name: "newest group first", detail: "resets the old group's tail" },
	{ policy: "oldest", name: "oldest frame first", detail: "sends everything, however late" },
];

export default function GroupsDiagram() {
	const viewers = VIEWERS.map((v) => ({ ...v, sim: new Sim(v.policy) }));
	const [bandwidth, setBandwidth] = createSignal(RATE * 0.75);
	const [frame, redraw] = createSignal(undefined, { equals: false });
	const tick = (dt: number) => {
		for (const v of viewers) v.sim.step(dt, bandwidth());
		redraw();
	};
	advance(PRESEED, tick);

	let root!: HTMLDivElement;
	let clock: ReturnType<typeof animate> | undefined;
	onMount(() => {
		clock = animate(root, tick);
		onCleanup(() => clock?.stop());
	});

	const live = createMemo(() => {
		frame();
		return viewers[0].sim.t;
	});
	const behind = viewers.map((v) =>
		createMemo(() => {
			frame();
			return v.sim.behind();
		}),
	);
	const color = (s: number) => (s > 1.5 ? COLOR.red : s > 0.5 ? COLOR.amber : COLOR.green);

	return (
		<Figure
			label="A camera encodes a keyframe and then small deltas, starting a new group every second. Two viewers get the same bandwidth. Sending the newest group first and resetting the old group's unsent tail keeps one near live. Sending every frame in order leaves the other further and further behind."
			controls={
				<>
					<Slider
						class="w-full sm:w-96"
						label="bandwidth"
						min={RATE * 0.4}
						max={RATE * 1.6}
						step={50}
						value={bandwidth()}
						text={rate(bandwidth())}
						onInput={(v) => {
							setBandwidth(v);
							if (!clock?.live()) advance(SETTLE, tick);
						}}
					/>
					<span class="text-xs text-ink-3">The camera needs {rate(RATE)}.</span>
					<span class="flex flex-wrap items-center gap-x-3 gap-y-1 lg:ml-auto">
						<Swatch color={COLOR.green}>arrived</Swatch>
						<Swatch color={COLOR.line}>waiting</Swatch>
						<Swatch color={COLOR.red} hatch>
							reset
						</Swatch>
					</span>
				</>
			}
		>
			<div ref={root}>
				<div class="grid grid-cols-3 gap-2 sm:gap-4">
					<Picture name="encoder" at={live()} status="live" color={COLOR.neutral} />
					<For each={viewers}>
						{(v, i) => (
							<Picture
								name={v.name}
								at={live() - behind[i()]()}
								status={`${behind[i()]().toFixed(1)} s behind live`}
								color={color(behind[i()]())}
							/>
						)}
					</For>
				</div>

				<div class="mt-6 grid gap-x-4 gap-y-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
					<Label name="encoder" detail="one keyframe, then deltas" />
					<Canvas
						class="h-14"
						draw={(c, w, h) => {
							frame();
							encoder(c, w, h, viewers[0].sim);
						}}
					/>
					<For each={viewers}>
						{(v) => (
							<>
								<Label name={v.name} detail={v.detail} />
								<Canvas
									class="h-9"
									draw={(c, w, h) => {
										frame();
										received(c, w, h, v.sim);
									}}
								/>
							</>
						)}
					</For>
				</div>
			</div>
		</Figure>
	);
}

function Picture(props: { name: string; at: number; status: string; color: string }) {
	return (
		<div class="min-w-0">
			<div class="overflow-hidden rounded-lg border-2 sm:rounded-xl" style={{ "border-color": props.color }}>
				<Feed track={CAMERA} at={FOOTAGE + props.at} />
			</div>
			<p class="mt-2 text-xs font-medium text-ink sm:text-sm">{props.name}</p>
			<p class="font-mono text-[0.7rem] sm:text-xs" style={{ color: props.color }}>
				{props.status}
			</p>
		</div>
	);
}

function Label(props: { name: string; detail: string }) {
	return (
		<p class="text-xs">
			<span class="font-medium text-ink">{props.name}</span>
			<span class="ml-2 text-ink-3 sm:ml-0 sm:block">{props.detail}</span>
		</p>
	);
}

const place = (sim: Sim, w: number) => {
	const width = w / WINDOW / FPS;
	return { width, x: (ts: number) => w - (sim.t - ts) * (w / WINDOW) };
};

// Every frame as tall as it is big, so the keyframes stand out.
function encoder(c: CanvasRenderingContext2D, w: number, h: number, sim: Sim) {
	const { width, x } = place(sim, w);
	const top = 14;
	for (const f of sim.frames) {
		const tall = (f.size / I_SIZE) * (h - top);
		c.fillStyle = f.index === 0 ? COLOR.text : COLOR.neutral;
		c.globalAlpha = f.index === 0 ? 1 : 0.55;
		c.fillRect(x(f.ts), h - tall, Math.max(1, width - 1), tall);
		if (f.index !== 0) continue;
		c.font = `600 10px ${MONO}`;
		c.textBaseline = "top";
		c.fillStyle = COLOR.neutral;
		c.globalAlpha = 1;
		c.fillText(w > 500 ? `group ${f.ts.toFixed(0)} s` : `${f.ts.toFixed(0)}s`, x(f.ts), 0);
	}
	c.globalAlpha = 1;
}

// What this viewer has of each group, one stream per group, and the frame it's showing.
function received(c: CanvasRenderingContext2D, w: number, h: number, sim: Sim) {
	const { width, x } = place(sim, w);
	for (const f of sim.frames) {
		const at = x(f.ts);
		if (f.reset !== undefined) hatch(c, at, 4, width, h - 8, COLOR.red);
		else {
			c.fillStyle = f.arrived === undefined ? COLOR.line : COLOR.green;
			c.fillRect(at, 4, width + 0.5, h - 8);
		}
	}
	c.fillStyle = "#131d33";
	for (const f of sim.frames) if (f.index === 0) c.fillRect(x(f.ts) - 1, 0, 2, h);

	const shown = sim.playable();
	if (!shown) return;
	const at = Math.min(w - 2, Math.max(2, x(shown.ts) + width));
	c.fillStyle = COLOR.text;
	c.fillRect(at - 1.5, 0, 3, h);
}
