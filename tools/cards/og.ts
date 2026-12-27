// The site's committed OG cards: the page cards in cards.ts plus one per blog
// post, built from its frontmatter. `just og` renders them; check-og.test.ts
// fails when a card's inputs changed since it was last rendered.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { type Card, OG_CARDS } from "./cards.ts";

const ROOT = join(import.meta.dirname, "..", "..");

// Maps each card's `ogOut` to the fingerprint of the inputs it was rendered
// from and the digest of the PNG that render wrote.
export const LOCK = join(ROOT, "tools/cards/og.lock.json");
export type Lock = Record<string, { inputs: string; png: string }>;

// Inputs shared by every card render. Keep this list in sync with the static
// data URLs and mesh artwork in render.ts, so a renderer or asset change marks
// every committed card stale instead of leaving old pixels behind the lock.
const RENDERER_FILES = [
	"tools/cards/render.ts",
	"public/home/logo.svg",
	"public/layout/favicon.svg",
	"tools/cards/jetbrains-mono-latin.woff2",
	"src/assets/fonts/public-sans-latin.woff2",
	"src/assets/fonts/dm-sans-latin.woff2",
	"src/assets/fonts/dm-mono-500-latin.woff2",
	"public/drawn/icon-globe.svg",
	"public/icons/cards/snapshot.svg",
	"public/demo/moqboy.svg",
	"public/demo/carla.svg",
	"public/voice/ai.svg",
	"public/icons/cards/mic.svg",
	"public/icons/cards/window.svg",
	"public/blog/open-for-business/viewers-1.svg",
	"public/icons/use-case/robotics.svg",
	"public/icons/use-case/contribution.svg",
	"public/icons/cards/linux.svg",
	"public/icons/cards/apple.svg",
	"public/icons/use-case/conferencing.svg",
] as const;

// A digest of the renderer source and every asset it embeds independently of
// a card's fields. Relative names make the digest stable across checkouts.
export function rendererFingerprint(): string {
	const hash = createHash("sha256");
	for (const path of RENDERER_FILES) {
		hash.update(path);
		hash.update("\0");
		hash.update(readFileSync(join(ROOT, path)));
		hash.update("\0");
	}
	return hash.digest("hex");
}

const RENDERER_DIGEST = rendererFingerprint();

// A hex SHA-256 digest.
export function sha256(data: string | Uint8Array): string {
	return createHash("sha256").update(data).digest("hex");
}

// A post's frontmatter block, parsed as the YAML it is.
function frontmatter(source: string): Record<string, string | undefined> {
	const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	if (!match) throw new Error("blog post has no frontmatter");
	return Bun.YAML.parse(match[1]) as Record<string, string | undefined>;
}

function blogCards(): Card[] {
	const dir = join(ROOT, "src/pages/blog");
	return readdirSync(dir)
		.filter((name) => name.endsWith(".mdx"))
		.sort()
		.map((name) => {
			const slug = basename(name, ".mdx");
			const fm = frontmatter(readFileSync(join(dir, name), "utf8"));
			const fit = fm.coverFit;
			if (fit !== undefined && fit !== "cover" && fit !== "contain") {
				throw new Error(`${name}: coverFit must be cover or contain, not ${fit}`);
			}
			return {
				slug: `og-blog-${slug}`,
				title: fm.title ?? slug,
				blogCover: fm.cover?.replace(/^\/+/, ""),
				blogCoverFit: fit,
				ogOut: `public/og/blog/${slug}.png`,
			};
		});
}

// Every committed OG card.
export function ogCards(): Card[] {
	return [...OG_CARDS, ...blogCards()];
}

// A hash of the card's fields and the art it embeds, so an edited title or
// redrawn cover marks its committed PNG stale.
export function fingerprint(card: Card): string {
	const hash = createHash("sha256").update(JSON.stringify(card));
	hash.update("\0");
	hash.update(RENDERER_DIGEST);
	for (const art of [card.art, card.blogCover]) {
		if (art) hash.update(readFileSync(join(ROOT, "public", art)));
	}
	return hash.digest("hex");
}
