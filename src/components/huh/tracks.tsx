// Section 4: the drone's tracks, pulled one by one by three viewers through a relay. Nobody watching means nobody
// encoding, and two viewers still cost the drone one upload.
import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { animate } from "./clock";
import { copies, downlink, opaque, pull, uplink } from "./demand";
import { Feed } from "./feed";
import { rate, TRACKS } from "./feeds";
import { Button, COLOR, Figure } from "./ui";

const ROWS = TRACKS.toReversed(); // the biggest first
const VIEWERS = ["pilot", "dashboard", "agent"];
const START = [
	"pilot/camera",
	"pilot/lidar",
	"pilot/telemetry",
	"dashboard/camera",
	"dashboard/telemetry",
	"agent/scout",
];

export default function TracksDiagram() {
	const [pulls, setPulls] = createSignal<ReadonlySet<string>>(new Set(START));
	const [e2ee, setE2ee] = createSignal(false);
	const [t, setT] = createSignal(8);
	const [news, setNews] = createSignal("Click a tile to subscribe or unsubscribe.");

	let root!: HTMLDivElement;
	onMount(() => {
		const clock = animate(root, (dt) => setT((t) => t + dt));
		onCleanup(() => clock.stop());
	});

	const toggle = (viewer: string, track: string) => {
		const next = new Set(pulls());
		const key = pull(viewer, track);
		const on = !next.delete(key);
		if (on) next.add(key);
		setPulls(next);
		const n = copies(next, VIEWERS, track);
		if (on) {
			setNews(
				n === 1
					? `${viewer} subscribed to ${track}, so the drone starts encoding it.`
					: `${viewer} subscribed to ${track}. The relay already has it, so the uplink doesn't change.`,
			);
		} else {
			setNews(
				n === 0
					? `Nobody wants ${track} any more, so the drone stops encoding it.`
					: `${viewer} left ${track}. The relay keeps it for the ${n === 1 ? "other viewer" : `other ${n}`}.`,
			);
		}
	};

	return (
		<Figure
			label="A drone offers five tracks through a relay to three viewers: a pilot, a dashboard, and an agent. Each viewer subscribes to the tracks it wants. A track with no subscribers is never encoded or sent, and one with several crosses the drone's uplink once."
			news={news()}
			controls={
				<>
					<Button
						onClick={() => {
							setPulls(new Set<string>());
							setNews("Nobody is watching, so every encoder is idle and nothing crosses the uplink.");
						}}
					>
						Unsubscribe everyone
					</Button>
					<Button
						pressed={e2ee()}
						onClick={() => {
							setE2ee(!e2ee());
							setNews(
								e2ee()
									? "Encrypted end to end: the relay routes opaque names and ciphertext. The viewers hold the key."
									: "Not end-to-end encrypted: the relay sees track names, though it still never parses a payload.",
							);
						}}
					>
						End-to-end encryption
					</Button>
				</>
			}
		>
			<div ref={root}>
				<div class="hidden grid-cols-[11rem_minmax(0,1fr)_27rem] gap-x-4 pb-3 lg:grid">
					<Total name="drone" detail="uplink" kbps={uplink(pulls(), VIEWERS, TRACKS)} />
					<div class="text-center">
						<Total name="relay" detail="downlink" kbps={downlink(pulls(), VIEWERS, TRACKS)} />
					</div>
					<ViewerNames />
				</div>
				<p class="flex justify-between gap-3 pb-3 font-mono text-xs text-ink-3 lg:hidden">
					<span>
						uplink <span class="text-accent-ink">{rate(uplink(pulls(), VIEWERS, TRACKS))}</span>
					</span>
					<span>
						downlink <span class="text-ink">{rate(downlink(pulls(), VIEWERS, TRACKS))}</span>
					</span>
				</p>
				<div class="lg:hidden">
					<ViewerNames />
				</div>

				<ul>
					<For each={ROWS}>
						{(track) => {
							const n = () => copies(pulls(), VIEWERS, track.name);
							const color = () => (n() ? track.color : COLOR.dim);
							// Dots drifting along the wire, closer together for a bigger track.
							const wire = () => {
								const gap = Math.round(46 - 9 * Math.log10(track.kbps));
								return {
									"background-color": COLOR.line,
									"background-image": n()
										? `repeating-linear-gradient(90deg, ${track.color} 0 6px, transparent 6px ${6 + gap}px)`
										: "none",
									"background-position-x": `${t() * 50}px`,
								};
							};
							return (
								<li class="grid items-center gap-x-4 gap-y-2 border-t border-line py-2.5 lg:grid-cols-[11rem_minmax(0,1fr)_27rem]">
									<div class="flex items-baseline justify-between gap-2 font-mono text-xs lg:block">
										<span class="text-sm font-medium" style={{ color: color() }}>
											{track.name}
										</span>
										<span class="lg:block" classList={{ "text-ink-3": n() > 0, "text-ink-3/60": n() === 0 }}>
											{n() ? `encoding ${rate(track.kbps)}` : "encoder idle"}
										</span>
									</div>
									<div class="hidden items-center gap-3 lg:flex" aria-hidden="true">
										<span class="h-1 flex-1 rounded-full" style={wire()} />
										<span
											class="w-28 rounded-md border border-line-strong bg-bg px-2 py-1.5 text-center font-mono text-xs"
											style={{ color: n() ? (e2ee() ? COLOR.violet : COLOR.text) : COLOR.dim }}
										>
											{n() ? (e2ee() ? opaque(track.name) : track.name) : "·"}
										</span>
										<span class="flex flex-1 flex-col gap-1.5">
											<For each={VIEWERS}>
												{(v) => (
													<span
														class="h-1 rounded-full"
														style={pulls().has(pull(v, track.name)) ? wire() : { background: `${COLOR.line}55` }}
													/>
												)}
											</For>
										</span>
									</div>
									<div class="grid grid-cols-3 gap-2">
										<For each={VIEWERS}>
											{(viewer) => {
												const on = () => pulls().has(pull(viewer, track.name));
												return (
													<button
														type="button"
														aria-pressed={on()}
														aria-label={`${viewer}: ${track.name}`}
														class="group relative aspect-[2/1] cursor-pointer overflow-hidden rounded-lg border transition-colors"
														classList={{
															"border-line-strong hover:border-ink-3": on(),
															"border-dashed border-line-strong bg-bg/50 hover:border-accent": !on(),
														}}
														onClick={() => toggle(viewer, track.name)}
													>
														<Show
															when={on()}
															fallback={
																<span class="font-mono text-xs text-ink-3 group-hover:text-accent-ink">
																	+ {track.name}
																</span>
															}
														>
															<Feed track={track} at={t()} />
														</Show>
													</button>
												);
											}}
										</For>
									</div>
								</li>
							);
						}}
					</For>
				</ul>
			</div>
		</Figure>
	);
}

function Total(props: { name: string; detail: string; kbps: number }) {
	return (
		<p>
			<span class="block font-semibold text-ink">{props.name}</span>
			<span class="font-mono text-xs text-ink-3">
				{props.detail} <span class="text-accent-ink">{rate(props.kbps)}</span>
			</span>
		</p>
	);
}

function ViewerNames() {
	return (
		<ul class="grid grid-cols-3 items-end gap-2 pb-2 text-center text-sm font-semibold text-ink lg:h-full lg:pb-0">
			<For each={VIEWERS}>{(v) => <li>{v}</li>}</For>
		</ul>
	);
}
