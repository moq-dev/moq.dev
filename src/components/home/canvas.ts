import { whileLive } from "@/lib/motion";

interface CanvasCallbacks {
	step: (dt: number) => void;
	render: () => void;
	resized: (width: number, height: number) => void;
	/** A static layer that `resized` marks for redraw. */
	backdrop?: HTMLCanvasElement;
}

export function createCanvasLoop(
	surface: Element,
	canvas: HTMLCanvasElement,
	{ step, render, resized, backdrop }: CanvasCallbacks,
) {
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Could not acquire 2d canvas context");

	let live = false;
	let frame = 0;
	let last = 0;

	const resize = () => {
		const { width, height } = canvas.getBoundingClientRect();
		if (width < 1 || height < 1) return;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(width * dpr);
		canvas.height = Math.round(height * dpr);
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		resized(width, height);
		render();
	};

	const tick = (now: number) => {
		const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
		last = now;
		step(dt);
		render();
		frame = requestAnimationFrame(tick);
	};

	return {
		ctx,
		get live() {
			return live;
		},
		toCanvas(e: PointerEvent) {
			const rect = canvas.getBoundingClientRect();
			return { x: e.clientX - rect.left, y: e.clientY - rect.top };
		},
		isControl(target: EventTarget | null) {
			return (
				target instanceof Element && Boolean(target.closest("a, button, input, summary, details, [data-no-canvas]"))
			);
		},
		repaint() {
			if (!live) render();
		},
		// The initial resize calls back synchronously, so start after the simulation is set up.
		start() {
			whileLive(surface, (next) => {
				live = next;
				cancelAnimationFrame(frame);
				if (!live) {
					render();
					return;
				}
				last = performance.now();
				frame = requestAnimationFrame(tick);
			});
			resize();
			new ResizeObserver(resize).observe(surface);
			// A GPU reset blanks each canvas and its transform. Nothing else would redraw a static layer.
			canvas.addEventListener("contextrestored", resize);
			backdrop?.addEventListener("contextrestored", resize);
		},
	};
}
