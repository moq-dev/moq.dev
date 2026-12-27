import { type Page, pages } from "../lib/pages";
import { markdownPath, SITE, SITE_DESCRIPTION } from "../lib/site";

// Each page links its Markdown version, as llmstxt.org suggests.
const entry = (page: Page) =>
	`- [${page.title}](${SITE}${markdownPath(new URL(page.url).pathname)})${page.description ? `: ${page.description}` : ""}`;

export function GET() {
	const all = pages();
	const list = (blog: boolean) =>
		all
			.filter((page) => page.blog === blog)
			.map(entry)
			.join("\n");

	const text = `# moq.dev

> ${SITE_DESCRIPTION}

## Docs

- [doc.moq.dev](https://doc.moq.dev/llms.txt): The protocol and library documentation, with its own llms.txt.
- [Browser support](https://doc.moq.dev/lib/js.md): Which transport each browser uses, including Safari's WebSocket fallback.
- [Transport](https://doc.moq.dev/concept/transport.md): QUIC, WebTransport, and how the WebSocket fallback works.
- [Standards](https://doc.moq.dev/concept/standard.md): The IETF drafts supported and how versions are negotiated.
- [MoQ, WebRTC, or LL-HLS?](https://doc.moq.dev/concept/use-case/compare.md): Latency, fan-out, playback, DRM, and ingest compared.

## Pages

${list(false)}

## Blog

${list(true)}
`;

	return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
