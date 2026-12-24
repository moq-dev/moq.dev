// The header's five live tracks, which introduce the drone the diagrams below all draw.
import { createSignal, For, onCleanup, onMount } from "solid-js";
import { animate } from "./clock";
import { Feed } from "./feed";
import { rate, TRACKS } from "./feeds";

export default function Strip() {
	const [t, setT] = createSignal(9.5); // just before the cat comes into view
	let root!: HTMLElement;
	onMount(() => {
		const clock = animate(root, (dt) => setT((t) => t + dt));
		onCleanup(() => clock.stop());
	});
	return (
		<figure ref={root}>
			<ul class="grid grid-cols-2 gap-3 sm:grid-cols-5">
				<For each={TRACKS.toReversed()}>
					{(track) => (
						<li class="overflow-hidden rounded-xl border border-line-strong bg-surface first:col-span-2 sm:first:col-span-1">
							<Feed track={track} at={t()} />
							<p class="flex flex-wrap items-baseline justify-between gap-x-2 px-3 py-2 font-mono text-xs">
								<span style={{ color: track.color }}>{track.name}</span>{" "}
								<span class="whitespace-nowrap text-ink-3">{rate(track.kbps)}</span>
							</p>
						</li>
					)}
				</For>
			</ul>
			<figcaption class="mt-3 text-[0.85rem] text-ink-3">
				A simulated drone and the five tracks it publishes. Most diagrams below draw this same flight.
			</figcaption>
		</figure>
	);
}
