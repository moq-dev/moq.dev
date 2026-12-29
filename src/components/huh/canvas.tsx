import { createEffect, createSignal, onCleanup, onMount } from "solid-js";

export type Draw = (c: CanvasRenderingContext2D, width: number, height: number) => void;

// A canvas sized by its CSS box and drawn in CSS pixels, so its text stays readable however narrow the page gets.
// `draw` runs again whenever a signal it reads changes, or the box resizes.
export function Canvas(props: { draw: Draw; class?: string }) {
	let el!: HTMLCanvasElement;
	const [box, setBox] = createSignal({ width: 0, height: 0 });

	onMount(() => {
		const c = el.getContext("2d");
		if (!c) throw new Error("no 2d canvas context");
		const observer = new ResizeObserver(([e]) => setBox({ width: e.contentRect.width, height: e.contentRect.height }));
		observer.observe(el);
		onCleanup(() => observer.disconnect());

		createEffect(() => {
			const { width, height } = box();
			if (!width || !height) return;
			const ratio = devicePixelRatio;
			const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
			// Resizing clears the canvas and its state, so only do it when the size really changed.
			if (el.width !== w || el.height !== h) Object.assign(el, { width: w, height: h });
			c.setTransform(ratio, 0, 0, ratio, 0, 0);
			c.clearRect(0, 0, width, height);
			props.draw(c, width, height);
		});
	});

	return (
		<div class={props.class} aria-hidden="true">
			<canvas ref={el} class="block size-full" />
		</div>
	);
}

// Diagonal stripes for media that never made it, like a barber pole in `color`.
export function hatch(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
	if (w <= 0) return;
	c.save();
	c.beginPath();
	c.rect(x, y, w, h);
	c.clip();
	c.globalAlpha *= 0.16;
	c.fillStyle = color;
	c.fillRect(x, y, w, h);
	c.globalAlpha /= 0.16;
	c.strokeStyle = color;
	c.lineWidth = 1.5;
	c.beginPath();
	// Anchored to the canvas rather than the span, so neighbouring spans line up.
	for (let i = Math.floor((x - h) / 6) * 6; i < x + w; i += 6) {
		c.moveTo(i, y + h);
		c.lineTo(i + h, y);
	}
	c.stroke();
	c.restore();
}
