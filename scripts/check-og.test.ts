import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderCard } from "../src/lib/og/render";
import { checkImage, dimensions, generatedCardErrors, metas } from "./check-og";

describe("social card image headers", () => {
	test("reads every allowed raster format", () => {
		expect(dimensions(readFileSync("public/layout/favicon.png"), ".png")).toEqual({ width: 512, height: 512 });
		expect(dimensions(readFileSync("public/blog/you-dont-need-it/sponge.jpg"), ".jpg")).toEqual({
			width: 480,
			height: 360,
		});
		expect(dimensions(readFileSync("public/blog/to-wasm/duck.jpeg"), ".jpeg")).toEqual({ width: 413, height: 255 });
		expect(dimensions(readFileSync("public/blog/replacing-hls-dash/buffering.gif"), ".gif")).toEqual({
			width: 498,
			height: 280,
		});
		expect(dimensions(readFileSync("public/blog/replacing-hls-dash/troll.webp"), ".webp")).toEqual({
			width: 217,
			height: 303,
		});
	});

	test("rejects non-image bytes with an image extension", () => {
		expect(dimensions(readFileSync("package.json"), ".png")).toBeUndefined();
	});

	test("rejects an image whose extension doesn't match its bytes", () => {
		expect(dimensions(readFileSync("public/layout/favicon.png"), ".jpg")).toBeUndefined();
	});
});

describe("seeded image headers", () => {
	let seed = 0x5eed_0609;
	/** An integer from min to max, inclusive. */
	const int = (min: number, max: number) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return min + Math.floor((seed / 2 ** 32) * (max - min + 1));
	};
	const choose = <T>(items: readonly T[]) => items[int(0, items.length - 1)];
	const bytes = (length: number) => Array.from({ length }, () => int(0, 255));
	const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
	const be = (value: number, size: number) =>
		Array.from({ length: size }, (_, i) => Math.floor(value / 256 ** (size - 1 - i)) % 256);
	const le = (value: number, size: number) => be(value, size).reverse();

	type Header = { ext: string; width: number; height: number; bytes: number[] };

	const png = (width = int(1, 2 ** 31 - 1), height = int(1, 2 ** 31 - 1)): Header => {
		const signature = [0x89, ...ascii("PNG\r\n"), 0x1a, 0x0a];
		const ihdr = [...be(13, 4), ...ascii("IHDR"), ...be(width, 4), ...be(height, 4), 8, 6, 0, 0, 0, ...bytes(4)];
		return { ext: ".png", width, height, bytes: [...signature, ...ihdr] };
	};
	const gif = (width = int(1, 65535), height = int(1, 65535)): Header => {
		const screen = [...le(width, 2), ...le(height, 2), ...bytes(3)];
		return { ext: ".gif", width, height, bytes: [...ascii(choose(["GIF87a", "GIF89a"])), ...screen] };
	};
	const webp = (width: number, height: number, type: string, payload: number[]): Header => {
		const chunk = [...ascii(type), ...le(payload.length, 4), ...payload];
		return {
			ext: ".webp",
			width,
			height,
			bytes: [...ascii("RIFF"), ...le(chunk.length + 4, 4), ...ascii("WEBP"), ...chunk],
		};
	};
	// The top two bits of each VP8 dimension are an upscaling hint.
	const vp8 = (width = int(1, 16383), height = int(1, 16383)) => {
		const scaled = (size: number) => le(size + int(0, 3) * 2 ** 14, 2);
		return webp(width, height, "VP8 ", [...bytes(3), 0x9d, 0x01, 0x2a, ...scaled(width), ...scaled(height)]);
	};
	// 14 bits of width - 1, 14 of height - 1, an alpha bit, and a 3-bit version, least significant first.
	const vp8l = (width = int(1, 16384), height = int(1, 16384)) =>
		webp(width, height, "VP8L", [0x2f, ...le(width - 1 + (height - 1) * 2 ** 14 + int(0, 1) * 2 ** 28, 4)]);
	const vp8x = (width = int(1, 2 ** 24), height = int(1, 2 ** 24)) =>
		webp(width, height, "VP8X", [...bytes(4), ...le(width - 1, 3), ...le(height - 1, 3)]);

	const segment = (marker: number, payload: number[]) => [
		...Array(int(1, 4)).fill(0xff),
		marker,
		...be(payload.length + 2, 2),
		...payload,
	];
	const frame = (marker: number, width: number, height: number) => {
		const components = choose([1, 3, 4]);
		return segment(marker, [8, ...be(height, 2), ...be(width, 2), components, ...bytes(3 * components)]);
	};
	const jpeg = (width = int(1, 65535), height = int(1, 65535)): Header => {
		const before = Array.from({ length: int(0, 6) }, () =>
			choose([
				// Application data and comments, whose bytes may look like markers.
				() => segment(choose([0xe0, 0xe1, 0xef, 0xfe, 0xdb]), bytes(int(0, 40))),
				// DHT, JPG and DAC sit among the frame markers. A frame header inside one is not a frame.
				() => segment(choose([0xc4, 0xc8, 0xcc]), frame(0xc0, 1, 1)),
				// Restart markers and TEM stand alone, with no length.
				() => [0xff, choose([0x01, 0xd0, 0xd3, 0xd7])],
			])(),
		).flat();
		const sof = choose([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc9, 0xcf]);
		return {
			ext: choose([".jpg", ".jpeg"]),
			width,
			height,
			bytes: [0xff, 0xd8, ...before, ...frame(sof, width, height)],
		};
	};
	const encoders = { png, gif, vp8, vp8l, vp8x, jpeg };
	const read = (header: number[], ext: string) => dimensions(Buffer.from(header), ext);

	for (const [name, encode] of Object.entries(encoders)) {
		test(`reads ${name} dimensions, and only from a whole header`, () => {
			for (let round = 0; round < 200; round++) {
				const { ext, width, height, bytes: header } = encode();
				const label = `${ext} ${Buffer.from(header).toString("hex")}`;
				expect(read(header, ext), label).toEqual({ width, height });
				expect(read([...header, ...bytes(20)], ext), label).toEqual({ width, height });
				for (let end = 0; end < header.length; end++) {
					expect(read(header.slice(0, end), ext), `${label} cut at ${end}`).toBeUndefined();
				}
				for (const other of [".png", ".jpg", ".gif", ".webp", ".svg"]) {
					if (other === ext || (ext === ".jpeg" && other === ".jpg")) continue;
					expect(read(header, other), `${label} as ${other}`).toBeUndefined();
				}
			}
		});
	}

	test("rejects corrupt JPEG segment chains", () => {
		const sof = frame(0xc0, 640, 480);
		const cases: Record<string, number[]> = {
			"no marker prefix": [0xff, 0xd8, 0xc0, ...sof.slice(sof.lastIndexOf(0xc0) + 1)],
			"junk between segments": [0xff, 0xd8, 0xff, 0xe0, 0, 2, 0x00, ...sof],
			"stuffed byte as a marker": [0xff, 0xd8, 0xff, 0x00, 0, 2, ...sof],
			"zero length": [0xff, 0xd8, 0xff, 0xe0, 0, 0, ...sof],
			"length of one": [0xff, 0xd8, 0xff, 0xe0, 0, 1, ...sof],
			"length past the end": [0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, ...sof],
			"end of image first": [0xff, 0xd8, 0xff, 0xd9, ...sof],
			"scan data first": [0xff, 0xd8, 0xff, 0xda, 0, 2, ...sof],
			"frame without components": [0xff, 0xd8, 0xff, 0xc0, 0, 8, 8, 1, 224, 2, 128, 0],
			"only padding": [0xff, 0xd8, 0xff, 0xff, 0xff],
		};
		for (const [name, header] of Object.entries(cases)) expect(read(header, ".jpg"), name).toBeUndefined();
	});

	test("never throws or reads past adversarial bytes", () => {
		const exts = [".png", ".jpg", ".jpeg", ".gif", ".webp"];
		const names = Object.keys(encoders) as (keyof typeof encoders)[];
		for (let round = 0; round < 5000; round++) {
			const { ext, bytes: header } = encoders[choose(names)]();
			for (let flips = int(1, 4); flips > 0; flips--)
				header[int(0, header.length - 1)] = choose([0, 0xff, int(0, 255)]);
			const noise = bytes(int(0, 64));
			for (const size of [
				read(header.slice(0, int(0, header.length)), ext),
				read(header, ext),
				read(noise, choose(exts)),
			]) {
				if (!size) continue;
				for (const side of [size.width, size.height]) {
					expect(Number.isInteger(side) && side >= 0 && side < 2 ** 32, `${side}`).toBe(true);
				}
			}
		}
	});

	test("rejects cards with a zero dimension", () => {
		const root = mkdtempSync(join(tmpdir(), "check-og-"));
		try {
			for (const encode of [png, gif, vp8, jpeg]) {
				for (const [width, height] of [
					[0, 675],
					[1200, 0],
				]) {
					const { ext, bytes: header } = encode(width, height);
					writeFileSync(join(root, `card${ext}`), Buffer.from(header));
					const { errors } = checkImage("og:image", `https://moq.dev/card${ext}`, root);
					expect(errors, `${ext} ${width}x${height}`).toEqual([expect.stringContaining("is not a valid")]);
				}
			}
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});

describe("social card tags", () => {
	test("reads metas in any attribute order, quoting, and encoding", () => {
		const found = metas(`<head>
			<meta property="og:title" content="Tom &amp; &quot;Jerry&quot; &#62;">
			<meta content="https://moq.dev/a.png?x=1&amp;y=2" data-x="1" property="og:image">
			<META NAME='twitter:image' CONTENT='https://moq.dev/b.png'/>
			<meta property="og:url"
				content=https://moq.dev/>
			<meta property="og:description">
			<!-- <meta property="og:comment" content="no"> -->
			<script>'<meta property="og:script" content="no">'</script>
		</head>`);
		expect(Object.fromEntries(found)).toEqual({
			"og:title": 'Tom & "Jerry" >',
			"og:image": "https://moq.dev/a.png?x=1&y=2",
			"twitter:image": "https://moq.dev/b.png",
			"og:url": "https://moq.dev/",
		});
	});

	test("rejects an image on another origin, even when the build has its path", () => {
		const check = (value: string) => checkImage("og:image", value, "public").errors;
		expect(check("https://moq.dev/layout/favicon.png")).toEqual([]);
		for (const origin of [
			"https://evil.example",
			"https://new.moq.dev",
			"https://moq.dev.evil.example",
			"https://moq.dev@evil.example",
			"https://moq.dev:8443",
		]) {
			expect(check(`${origin}/layout/favicon.png`), origin).toEqual([expect.stringContaining("is not on")]);
		}
		expect(check("http://moq.dev/layout/favicon.png")).toEqual([expect.stringContaining("is not https")]);
		expect(check("/layout/favicon.png")).toEqual([expect.stringContaining("not an absolute URL")]);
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
