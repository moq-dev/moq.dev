import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderCard } from "../src/lib/og/render";
import { dimensions, generatedCardErrors } from "./check-og";

describe("social card image headers", () => {
	test("reads every allowed raster format", () => {
		expect(dimensions("public/layout/favicon.png", ".png")).toEqual({ width: 512, height: 512 });
		expect(dimensions("public/blog/you-dont-need-it/sponge.jpg", ".jpg")).toEqual({ width: 480, height: 360 });
		expect(dimensions("public/blog/to-wasm/duck.jpeg", ".jpeg")).toEqual({ width: 413, height: 255 });
		expect(dimensions("public/blog/replacing-hls-dash/buffering.gif", ".gif")).toEqual({ width: 498, height: 280 });
		expect(dimensions("public/blog/replacing-hls-dash/troll.webp", ".webp")).toEqual({ width: 217, height: 303 });
	});

	test("rejects non-image bytes with an image extension", () => {
		expect(dimensions("package.json", ".png")).toBeUndefined();
	});

	test("rejects an image whose extension doesn't match its bytes", () => {
		expect(dimensions("public/layout/favicon.png", ".jpg")).toBeUndefined();
	});
});

test("checks the default card and even unreferenced cards under og/ for exact dimensions", async () => {
	const card = await renderCard({ title: "**Huh?**", art: "huh/cat-huh.svg" });
	const rendered = Buffer.from(await card.arrayBuffer());
	const root = mkdtempSync(join(tmpdir(), "check-og-"));
	try {
		mkdirSync(join(root, "layout"));
		mkdirSync(join(root, "og/page"), { recursive: true });
		const home = join(root, "layout/og.png");
		const page = join(root, "og/page/huh.png");
		writeFileSync(home, rendered);
		writeFileSync(page, rendered);
		expect(generatedCardErrors(root)).toEqual([]);
		await new Bun.Image(rendered).resize(1199, 675).write(page);
		await new Bun.Image(rendered).resize(1200, 674).write(home);
		expect(generatedCardErrors(root)).toEqual([`${home} is not exactly 1200x675`, `${page} is not exactly 1200x675`]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("renders mesh cards at the canonical dimensions", async () => {
	const card = await renderCard({ title: "Mesh card", mesh: true });
	const image = new Bun.Image(await card.arrayBuffer());
	expect(await image.metadata()).toMatchObject({ width: 1200, height: 675 });
});

test("changing the full-bleed artwork changes the rendered pixels", async () => {
	async function pixels(cover: string) {
		const card = await renderCard({ title: "Vibe Slopped Cryptography", cover });
		// Decode and re-encode to compare image content independently of Takumi's PNG metadata.
		return new Bun.Image(await card.arrayBuffer()).png().bytes();
	}
	const rind = await pixels("/blog/rind/cover.svg");
	const onion = await pixels("/blog/moq-onion/onion.svg");
	expect(rind).not.toEqual(onion);
});

test("rejects a single wide word and a title that wraps below the card", async () => {
	for (const title of ["W".repeat(80), "many words ".repeat(40)]) {
		await expect(renderCard({ title, art: "huh/cat-huh.svg" })).rejects.toThrow("overflows");
	}
});
