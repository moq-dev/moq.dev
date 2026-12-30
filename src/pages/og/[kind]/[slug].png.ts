import { basename } from "node:path";
import type { APIRoute } from "astro";
import { type Card, renderCard } from "../../../lib/og/render";
import { posts } from "../../../lib/posts";

const PAGES: Array<{ slug: string; title: string; art: string }> = [
	{ slug: "robotics", title: "**Robotics** over MoQ", art: "icons/use-case/robotics.svg" },
	{ slug: "distribution", title: "**Distribution** at scale", art: "icons/use-case/distribution.svg" },
	{ slug: "contribution", title: "Live **Contribution**", art: "icons/use-case/contribution.svg" },
	{ slug: "ai", title: "Voice and **video AI**", art: "icons/use-case/voice-video-ai.svg" },
	{ slug: "interactive", title: "**Interactive** apps", art: "demo/moqboy.svg" },
	{ slug: "conferencing", title: "**Conferencing**", art: "icons/use-case/conferencing.svg" },
	{ slug: "demo", title: "Try **MoQ** live.", art: "demo/moqboy.svg" },
	{ slug: "boy", title: "**MoQ Boy**", art: "demo/moqboy.svg" },
	{ slug: "carla", title: "**CARLA** over MoQ", art: "demo/carla.svg" },
	{ slug: "voice", title: "**Voice AI**", art: "voice/ai.svg" },
	{ slug: "publish", title: "**Publish** live", art: "icons/use-case/contribution.svg" },
	{ slug: "watch", title: "**Watch** live", art: "demo/bunny.svg" },
	{ slug: "huh", title: "**Huh?**", art: "huh/cat-huh.svg" },
	{ slug: "compare", title: "**moq-lite** vs moq-transport", art: "home/ietf.svg" },
	{ slug: "blog", title: "Media over QUIC **Blog**", art: "blog/open-for-business/viewers-1.svg" },
];

export function getStaticPaths() {
	return [
		...PAGES.map(({ slug, ...card }) => ({ params: { kind: "page", slug }, props: card })),
		...posts.map(({ url, frontmatter: { title, cover, coverFit } }) => ({
			params: { kind: "blog", slug: basename(url) },
			props: { title, cover, coverFit },
		})),
	];
}

export const GET: APIRoute<Card> = ({ props }) => renderCard(props);
