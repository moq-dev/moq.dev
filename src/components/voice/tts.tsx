// Text-to-speech: the AI talks faster than real-time, the human listens at human speed.
import { Diagram } from "./diagram";
import { AXIS, PANELS } from "./models/tts";

const LABELS = {
	webrtc: "Text-to-speech over WebRTC: audio is sent at human speed, and packet loss erases half the sentence.",
	moq: "Text-to-speech over MoQ: audio is sent ahead and buffered, so retransmits arrive before playback needs them.",
};

export default function TextToSpeech(props: { transport: "webrtc" | "moq" }) {
	return (
		<Diagram
			axis={AXIS}
			panel={PANELS[props.transport]}
			legend={{ done: "sent / played", have: "generated / buffered" }}
			label={LABELS[props.transport]}
		/>
	);
}
