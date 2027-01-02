// Speech-to-text: a human talks at human speed, the AI listens over a lossy network.
import { Diagram } from "./diagram";
import { AXIS, PANELS } from "./models/stt";

const LABELS = {
	webrtc: "Speech-to-text over WebRTC: packet loss erases “capital”, so the AI answers the wrong question.",
	moq: "Speech-to-text over MoQ: lost audio is retransmitted, and the AI catches up before you finish talking.",
};

export default function SpeechToText(props: { transport: "webrtc" | "moq" }) {
	return (
		<Diagram
			axis={AXIS}
			panel={PANELS[props.transport]}
			legend={{ done: "spoken / understood", have: "received, not yet understood" }}
			label={LABELS[props.transport]}
		/>
	);
}
