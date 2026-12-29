// Shared hand-drawn SVG icon loader and canvas renderer.
// Caches HTMLImageElement instances across components and invokes `onLoad`
// so paused/static canvases repaint as soon as icons arrive.

const cache = new Map<string, HTMLImageElement>();
// `complete` is also true for a broken image, which drawImage() throws on.
const loaded = new WeakSet<HTMLImageElement>();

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
