import { pages } from "../lib/pages";
import { day } from "../lib/schema";
import { markdownPath, SITE, SITE_DESCRIPTION, USE_CASE_PATHS } from "../lib/site";

const DEMOS = ["/boy", "/carla", "/demo", "/publish", "/voice", "/watch"];

export function GET() {
	const overview: string[] = [];
	const cases: string[] = [];
	const demos: string[] = [];
	const optional: string[] = [];
	for (const page of pages()) {
		const path = new URL(page.url).pathname;
		const route = path.replace(/\/$/, "");
		if (page.blog && !page.date) throw new Error(`llms.txt: missing publication date for ${path}`);
		const date = page.date ? ` (${day(page.date)})` : "";
		const description = page.description ? `: ${page.description}` : "";
		const entry = `- [${page.title}](${SITE}${markdownPath(path)})${date}${description}`;
		if (path.startsWith("/blog/")) optional.push(entry);
		else if (USE_CASE_PATHS.includes(route)) cases.push(entry);
		else if (DEMOS.includes(route)) demos.push(entry);
		else overview.push(entry);
	}

	const text = `# moq.dev

> ${SITE_DESCRIPTION}

## Docs

- [doc.moq.dev](https://doc.moq.dev/llms.txt): The protocol and library documentation, with its own llms.txt.
- [Full documentation](https://doc.moq.dev/llms-full.txt): Read the protocol and library guides in one file.
- [Agent setup](https://doc.moq.dev/setup/agent.md): The MoQ workflow and app-building skill for coding agents.
- [Browser support](https://doc.moq.dev/lib/js.md): Which transport each browser uses, including Safari's WebSocket fallback.
- [Transport](https://doc.moq.dev/concept/transport.md): QUIC, WebTransport, and how the WebSocket fallback works.
- [Standards](https://doc.moq.dev/concept/standard.md): The IETF drafts supported and how versions are negotiated.
- [MoQ, WebRTC, or LL-HLS?](https://doc.moq.dev/concept/use-case/compare.md): Latency, fan-out, playback, DRM, and ingest compared.
- [bench.moq.dev](https://bench.moq.dev/llms.txt): Monthly head-to-head A/V and Voice AI transport benchmarks run by the MoQ project, with raw receipts and its own llms.txt.
- [Libraries](https://doc.moq.dev/lib.md): Choose an implementation or language binding.
- [moq-cli](https://doc.moq.dev/bin/cli.md): Publish, play, or convert media from the command line.
- [moq.dev in one file](${SITE}/llms-full.txt): The overview, explainer, use cases, and demos.

## Overview & Explainer

${overview.join("\n")}

## Use Cases

${cases.join("\n")}

## Live Demos

${demos.join("\n")}

## Optional

Blog posts may describe older APIs. For current APIs, see [doc.moq.dev](https://doc.moq.dev/llms.txt).

${optional.join("\n")}
`;

	return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
