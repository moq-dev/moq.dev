import { renderCard } from "../../lib/og/render";

export function GET() {
	return renderCard({ title: "Real-time latency and **massive scale.**", mesh: true });
}
