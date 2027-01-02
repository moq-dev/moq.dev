// One switch for every looping animation on the site. The motion toggle sets `.still`
// (paused) or `.moving` (played) on <html>; with neither, the OS reduced-motion setting
// decides. CSS reads the same state through the `still` variant in global.css.

const reducedMotion = () =>
	typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : undefined;

export function isStill() {
	if (typeof document === "undefined") return false;
	const root = document.documentElement;
	return root.classList.contains("still") || (!!reducedMotion()?.matches && !root.classList.contains("moving"));
}

export function setStill(still: boolean) {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	root.classList.toggle("still", still);
	root.classList.toggle("moving", !still);
	try {
		localStorage.setItem("motion", still ? "off" : "on");
	} catch {
		// Private mode or blocked storage: the choice lasts until the next page load.
	}
	document.dispatchEvent(new Event("motion"));
}

// Calls `run` whenever the motion toggle or the OS setting changes. Returns a function that stops listening.
export function onMotion(run: () => void): () => void {
	const reduced = reducedMotion();
	document.addEventListener("motion", run);
	reduced?.addEventListener("change", run);
	return () => {
		document.removeEventListener("motion", run);
		reduced?.removeEventListener("change", run);
	};
}

// Calls `run` as `el` enters or leaves the viewport, shrunk by `rootMargin`. Returns a function that stops watching.
function onScreen(el: Element, run: (visible: boolean) => void, rootMargin?: string): () => void {
	let stopped = false;
	const observer = new IntersectionObserver(
		(entries) => {
			// disconnect() doesn't drop entries already queued, so ignore any that arrive after cleanup.
			const entry = entries.at(-1);
			if (!stopped && entry) run(entry.isIntersecting);
		},
		{ rootMargin },
	);
	observer.observe(el);
	return () => {
		stopped = true;
		observer.disconnect();
	};
}

// Calls `run(true)` while `el` is on screen, the tab is visible, and motion is on, and
// `run(false)` as soon as any of those stops being true. It also calls `run(false)` right
// away, so something that starts offscreen is paused before it's ever seen. Returns a function that stops watching.
export function whileLive(el: Element, run: (live: boolean) => void): () => void {
	let visible = false;
	let live: boolean | undefined;
	const sync = () => {
		const next = visible && !document.hidden && !isStill();
		if (next === live) return;
		live = next;
		run(next);
	};
	const offScreen = onScreen(el, (next) => {
		visible = next;
		sync();
	});
	const offMotion = onMotion(sync);
	document.addEventListener("visibilitychange", sync);
	sync();
	return () => {
		offScreen();
		offMotion();
		document.removeEventListener("visibilitychange", sync);
	};
}

// What decides whether a figure with its own controls is playing.
export interface Playback {
	visible: boolean; // any of it is on screen
	reached: boolean; // it got to the middle of the screen, where the reader is looking, since it was last offscreen
	hidden: boolean; // the tab is in the background
	still: boolean; // motion is off
	// "auto" follows the motion toggle. Pressing play overrides the toggle, until the figure leaves the screen or
	// motion is turned off again. Pressing pause lasts until play is pressed.
	intent: "auto" | "play" | "pause";
}

export type PlaybackEvent =
	{ type: "visible" | "midscreen" | "hidden" | "still"; on: boolean } | { type: "play" | "pause" };

export function playback(s: Playback, e: PlaybackEvent): Playback {
	const auto = s.intent === "play" ? "auto" : s.intent;
	switch (e.type) {
		case "visible":
			return e.on ? { ...s, visible: true } : { ...s, visible: false, reached: false, intent: auto };
		case "midscreen":
			return { ...s, reached: s.reached || e.on };
		case "hidden":
			return { ...s, hidden: e.on };
		case "still":
			return { ...s, still: e.on, intent: e.on ? auto : s.intent };
		default:
			return { ...s, intent: e.type };
	}
}

export function isRunning(s: Playback): boolean {
	if (!s.visible || s.hidden) return false;
	return s.intent === "play" || (s.intent === "auto" && s.reached && !s.still);
}

// Longest step a single frame may take, so resuming never jumps the animation.
const MAX_DT = 0.1;

export interface Player {
	play(): void;
	pause(): void;
	stop(): void; // for cleanup; it never runs again
}

// Animates a figure that has its own controls: `tick(dt)` runs with elapsed seconds on every frame while `playback`
// says it's playing, and nothing is scheduled otherwise. `change` hears each start and stop.
export function createPlayer(
	el: Element,
	{ tick, change }: { tick: (dt: number) => void; change?: (running: boolean) => void },
): Player {
	let state: Playback = {
		visible: false,
		reached: false,
		hidden: document.hidden,
		still: isStill(),
		intent: "auto",
	};
	let running = false;
	let stopped = false;
	let frame = 0;
	let last = 0;

	const loop = (now: number) => {
		const dt = Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
		last = now;
		// Scheduled first, so a tick that pauses cancels it.
		frame = requestAnimationFrame(loop);
		tick(dt);
	};
	const send = (event: PlaybackEvent) => {
		if (stopped) return;
		state = playback(state, event);
		const next = isRunning(state);
		if (next === running) return;
		running = next;
		if (running) {
			last = performance.now();
			frame = requestAnimationFrame(loop);
		} else {
			cancelAnimationFrame(frame);
		}
		change?.(running);
	};

	const onHidden = () => send({ type: "hidden", on: document.hidden });
	document.addEventListener("visibilitychange", onHidden);
	const cleanups = [
		onScreen(el, (on) => send({ type: "visible", on })),
		onScreen(el, (on) => send({ type: "midscreen", on }), "-25% 0px -25% 0px"),
		onMotion(() => send({ type: "still", on: isStill() })),
		() => document.removeEventListener("visibilitychange", onHidden),
	];
	return {
		play: () => send({ type: "play" }),
		pause: () => send({ type: "pause" }),
		stop: () => {
			stopped = true;
			running = false;
			cancelAnimationFrame(frame);
			for (const cleanup of cleanups) cleanup();
		},
	};
}
