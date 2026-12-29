import { onMount } from "solid-js";
import { Canvas } from "./canvas";
import { load, type Track } from "./feeds";
import { HEIGHT, WIDTH } from "./flight";

// One track's picture as captured at `at` seconds, or nothing when the viewer has none.
export function Feed(props: { track: Track; at: number | undefined; class?: string }) {
	onMount(load);
	return (
		<Canvas
			class={`aspect-[2/1] bg-[#020617] ${props.class ?? ""}`}
			draw={(c, w, h) => {
				if (props.at === undefined) return;
				c.scale(w / WIDTH, h / HEIGHT);
				props.track.paint(c, Math.max(0, props.at), props.track.color);
			}}
		/>
	);
}
