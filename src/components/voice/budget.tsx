// Two latency budgets: one upstream from your mic, fanned out to two subscribers that wait different amounts for lost audio.
import { Diagram } from "./diagram";
import { AXIS, PANEL } from "./models/budget";

export default function Budget() {
	return (
		<Diagram
			axis={AXIS}
			panel={PANEL}
			legend={{ done: "spoken / understood", have: "received, not yet understood" }}
			label="Two subscribers share one upstream. The 500ms speech-to-speech subscriber gives up on the lost audio and stalls politely, while the 5s speech-to-text subscriber waits for retransmits and answers correctly."
		/>
	);
}
