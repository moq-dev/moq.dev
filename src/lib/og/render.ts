import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Renderer } from "@takumi-rs/core";
import { meshArt } from "./mesh";

export type Card = { title: string } & (
	| { mesh: true }
	| { art: string }
	| { cover: string; coverFit?: "cover" | "contain" }
);

const width = 1200;
const height = 675;
const renderer = new Renderer();
const mark = readFileSync("public/layout/favicon.svg");
await Promise.all([
	renderer.registerFont({
		name: "Public Sans",
		data: readFileSync("src/assets/fonts/public-sans-latin.woff2"),
	}),
	renderer.registerFont({ name: "DM Sans", data: readFileSync("src/assets/fonts/dm-sans-latin.woff2") }),
	renderer.registerFont({
		name: "DM Mono",
		data: readFileSync("src/assets/fonts/dm-mono-500-latin.woff2"),
	}),
]);

// Center the title between the bottom of the mark (48 + 96), plus its 24px gap, and the bottom padding.
const top = 48 + 96 + 24;
const space = height - top - 76;

async function headline(title: string, maxWidth: number) {
	const text = title
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replace(
			/\*\*([^*]+)\*\*/g,
			'<span style="text-decoration: underline #22c55e 0.085em; text-underline-offset: 0.14em">$1</span>',
		);
	// Keep the original card type scale, stepping down if the actual glyphs don't fit.
	const length = title.replaceAll("**", "").length;
	for (const [limit, size] of [
		[14, 114],
		[22, 98],
		[30, 86],
		[40, 76],
		[Number.POSITIVE_INFINITY, 58],
	]) {
		if (length > limit) continue;
		const html = `<div style="width: ${maxWidth}px; font: 800 ${size}px/1.06 'Public Sans', 'DM Sans';
			letter-spacing: -0.03em; text-wrap: balance; color: #f8fafc; text-shadow: 0 4px 24px rgba(2,6,23,0.55)">${text}</div>`;
		// An unbreakable word can paint beyond the layout box. Check every run, including inline emphasis.
		const box = await renderer.measure(html, { width: maxWidth });
		if (box.height <= space && box.runs.length && box.runs.every((run) => run.x + run.width <= maxWidth)) {
			return `<div style="position:absolute; left:56px; top:${top + (space - box.height) / 2}px; width:${maxWidth}px">${html}</div>`;
		}
	}
	throw new Error(`OG title overflows the ${width}x${height} card: ${title}`);
}

// The root needs explicit dimensions so its absolutely positioned, full-bleed children fill the canvas.
const css = `
.card {
	position: relative; width: ${width}px; height: ${height}px; overflow: hidden;
	background: radial-gradient(rgba(148,163,184,0.14) 1.3px, transparent 1.3px) 0 0 / 34px 34px,
		radial-gradient(46% 68% at 76% 52%, rgba(34,197,94,0.16), rgba(56,189,248,0.04) 55%, transparent 80%), #0f172a;
}
.mark {
	position: absolute; left: 56px; top: 48px; width: 96px; height: 96px;
	padding: 8px; border-radius: 22px; border: 2px solid rgba(148,163,184,0.28);
	background: #0f172a; box-shadow: 0 12px 32px rgba(2,6,23,0.65);
}
.page, .contain { position: absolute; object-fit: contain }
.page { top: 104px; right: 68px; width: 420px; height: 467px; filter: drop-shadow(0 0 36px rgba(34,197,94,0.18)) }
.contain { top: 32px; right: 28px; width: 540px; height: 611px }
.mesh, .cover, .scrim { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover }
.cover.svg { transform: translateX(130px) scale(1.06) }
.cover + .scrim {
	background: linear-gradient(90deg, rgba(15,23,42,0.97), rgba(15,23,42,0.9) 38%, rgba(15,23,42,0.36) 66%, rgba(15,23,42,0.08));
}
.mesh + .scrim { background: linear-gradient(90deg, #0f172a, rgba(15,23,42,0.92) 42%, transparent 68%) }
`;

export async function renderCard(card: Card): Promise<Response> {
	if ("cover" in card && card.coverFit !== undefined && card.coverFit !== "cover" && card.coverFit !== "contain") {
		throw new Error(`${card.title}: coverFit must be cover or contain`);
	}
	const layout = "mesh" in card ? "mesh" : "art" in card ? "page" : (card.coverFit ?? "cover");
	const path = "art" in card ? card.art : "cover" in card ? card.cover : "";
	if (!("mesh" in card) && !/\.(svg|png|jpe?g)$/i.test(path)) throw new Error(`Unsupported OG art: ${path}`);
	const art = "mesh" in card ? Buffer.from(meshArt()) : await readFile(join("public", path));
	const title = await headline(card.title, layout === "cover" ? 680 : layout === "mesh" ? 640 : 570);
	const html = `<div class="card">
		<img class="${layout}${/\.svg$/i.test(path) ? " svg" : ""}" src="art">
		<div class="scrim"></div>
		<img class="mark" src="mark">
		${title}
	</div>`;
	const png = await renderer.render(html, {
		width,
		height,
		css: [css],
		format: "png",
		images: [
			{ src: "art", data: art },
			{ src: "mark", data: mark },
		],
	});
	return new Response(png, { headers: { "Content-Type": "image/png" } });
}
