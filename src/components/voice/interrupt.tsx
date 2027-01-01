// Interruptions: the AI has already sent its answer ahead into your buffer, then you tell it to stop.
import { Diagram } from "./diagram";
import { AXIS, PANELS } from "./models/interrupt";

const LABELS = {
	same: "A naive interruption over a single MoQ track: the answer is already buffered, so the AI keeps talking after you say stop, and its reply only plays once the buffer runs out.",
	new: "Interrupting by replacing the MoQ track: your stop reaches the AI, it starts a new track, and the old track's buffered audio is discarded.",
};

export default function Interrupt(props: { track: "same" | "new" }) {
	return (
		<Diagram
			axis={AXIS}
			panel={PANELS[props.track]}
			legend={{ done: "sent / played", have: "generated / buffered", lost: "discarded" }}
			label={LABELS[props.track]}
		/>
	);
}
