// Shared hand-drawn SVG icon loader and canvas renderer.
// Caches HTMLImageElement instances across components and invokes `onLoad`
// so paused/static canvases repaint as soon as icons arrive.

const cache = new Map<string, HTMLImageElement>();
// `complete` is also true for a broken image, which drawImage() throws on.
const loaded = new WeakSet<HTMLImageElement>();
// Bounded cache of DPR-matched node bitmaps, so settled nodes do not rasterize
// their SVG and circle paths again on every frame.
const MAX_NODE_CACHE = 96;
const nodeCache = new Map<string, { canvas: HTMLCanvasElement; cssSize: number }>();

export function loadIcon(src: string, onLoad?: () => void): HTMLImageElement {
	let img = cache.get(src);
	if (!img) {
		const created = new Image();
		created.addEventListener("load", () => loaded.add(created), { once: true });
		created.decoding = "async";
		created.src = src;
		cache.set(src, created);
		img = created;
	}
	if (onLoad && !loaded.has(img)) {
		img.addEventListener("load", onLoad, { once: true });
	}
	return img;
}

// Draws an SVG icon centered at (x, y), fitting within a `maxSize` box while
// preserving its intrinsic aspect ratio. Returns true if the image was ready.
export function drawIcon(
	ctx: CanvasRenderingContext2D,
	src: string,
	x: number,
	y: number,
	maxSize: number,
	onLoad?: () => void,
): boolean {
	const img = loadIcon(src, onLoad);
	if (!loaded.has(img)) return false;
	// Older Firefox (128 ESR) reports no natural size for an SVG with only a viewBox, and fits
	// the viewBox inside whatever box it draws into, so the square box keeps the ratio.
	const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
	const w = ratio >= 1 ? maxSize : maxSize * ratio;
	const h = ratio >= 1 ? maxSize / ratio : maxSize;
	ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
	return true;
}

// Draws a pre-composited circular pad + border + centered SVG icon from a DPR-matched sprite cache.
// Returns true if the icon was ready and drawn.
export function drawNodeSprite(
	ctx: CanvasRenderingContext2D,
	src: string,
	x: number,
	y: number,
	iconSize: number,
	padR: number,
	fillStyle: string,
	strokeStyle: string,
	lineWidth: number,
	onLoad?: () => void,
): boolean {
	const img = loadIcon(src, onLoad);
	if (!loaded.has(img)) return false;
	const dpr = ctx.getTransform().a;
	const key = `${src}|${iconSize.toFixed(2)}|${padR.toFixed(2)}|${fillStyle}|${strokeStyle}|${lineWidth}|${dpr}`;
	let entry = nodeCache.get(key);
	if (!entry) {
		if (typeof document === "undefined") return false;
		const px = Math.ceil((padR + lineWidth / 2) * dpr) * 2 + 2;
		const cssSize = px / dpr;
		const off = document.createElement("canvas");
		off.width = px;
		off.height = px;
		const octx = off.getContext("2d");
		if (!octx) return false;
		octx.setTransform(dpr, 0, 0, dpr, 0, 0);
		const c = cssSize / 2;
		octx.fillStyle = fillStyle;
		octx.beginPath();
		octx.arc(c, c, padR, 0, Math.PI * 2);
		octx.fill();
		octx.strokeStyle = strokeStyle;
		octx.lineWidth = lineWidth;
		octx.beginPath();
		octx.arc(c, c, padR, 0, Math.PI * 2);
		octx.stroke();
		const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
		const w = ratio >= 1 ? iconSize : iconSize * ratio;
		const h = ratio >= 1 ? iconSize / ratio : iconSize;
		octx.drawImage(img, c - w / 2, c - h / 2, w, h);
		if (nodeCache.size >= MAX_NODE_CACHE) {
			const oldest = nodeCache.keys().next().value;
			if (oldest !== undefined) nodeCache.delete(oldest);
		}
		entry = { canvas: off, cssSize };
		nodeCache.set(key, entry);
		off.addEventListener("contextlost", () => nodeCache.delete(key), { once: true });
	}
	const half = entry.cssSize / 2;
	// Keep the fractional center shared with links, labels and flash rings.
	ctx.drawImage(entry.canvas, x - half, y - half, entry.cssSize, entry.cssSize);
	return true;
}
