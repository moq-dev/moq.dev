import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	createPlayer,
	isRunning,
	isStill,
	onMotion,
	type Playback,
	type PlaybackEvent,
	playback,
	setStill,
	whileLive,
} from "./motion";

// Just enough of a browser to drive the real module: events, classes, observers, and animation frames by hand.
class Classes {
	names = new Set<string>();
	contains = (name: string) => this.names.has(name);
	toggle = (name: string, on: boolean) => (on ? this.names.add(name) : this.names.delete(name));
}

class Observer {
	static all = new Set<Observer>();
	watching = false;
	constructor(
		readonly run: (entries: { isIntersecting: boolean }[]) => void,
		readonly options?: { rootMargin?: string },
	) {
		Observer.all.add(this);
	}
	observe() {
		this.watching = true;
	}
	disconnect() {
		this.watching = false;
	}
}

class Doc extends EventTarget {
	hidden = false;
	documentElement = { classList: new Classes() };
}

const GLOBALS = [
	"document",
	"matchMedia",
	"localStorage",
	"IntersectionObserver",
	"requestAnimationFrame",
	"cancelAnimationFrame",
] as const;
const saved = new Map(GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));

let doc: Doc;
let media: EventTarget & { matches: boolean };
let listeners: number;
let storage: Map<string, string>;
let frames: Map<number, (now: number) => void>;
let ids: number;
const el = {} as Element;

// Counts listeners so a leaked one shows.
const counted = <T extends EventTarget>(target: T): T => {
	const { addEventListener: add, removeEventListener: remove } = target;
	target.addEventListener = (...args: Parameters<typeof add>) => {
		listeners++;
		add.apply(target, args);
	};
	target.removeEventListener = (...args: Parameters<typeof remove>) => {
		listeners--;
		remove.apply(target, args);
	};
	return target;
};

const fake = (name: (typeof GLOBALS)[number], value: unknown) =>
	Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

beforeEach(() => {
	listeners = 0;
	ids = 0;
	frames = new Map();
	storage = new Map();
	Observer.all.clear();
	doc = counted(new Doc());
	media = counted(Object.assign(new EventTarget(), { matches: false }));
	fake("document", doc);
	fake("matchMedia", () => media);
	fake("localStorage", { setItem: (key: string, value: string) => storage.set(key, value) });
	fake("IntersectionObserver", Observer);
	fake("requestAnimationFrame", (run: (now: number) => void) => {
		frames.set(++ids, run);
		return ids;
	});
	fake("cancelAnimationFrame", (id: number) => frames.delete(id));
});

afterEach(() => {
	for (const [name, descriptor] of saved) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

const report = (match: (o: Observer) => boolean, ...on: boolean[]) => {
	for (const o of Observer.all) if (match(o)) o.run(on.map((isIntersecting) => ({ isIntersecting })));
};
const scroll = (...on: boolean[]) => report((o) => !o.options?.rootMargin, ...on);
const midscreen = (...on: boolean[]) => report((o) => !!o.options?.rootMargin, ...on);
const hide = (hidden: boolean) => {
	doc.hidden = hidden;
	doc.dispatchEvent(new Event("visibilitychange"));
};
const prefer = (reduced: boolean) => {
	media.matches = reduced;
	media.dispatchEvent(new Event("change"));
};
// Runs one animation frame.
const frame = (now: number) => {
	const due = [...frames.values()];
	frames.clear();
	for (const run of due) run(now);
};

test("isStill: the toggle wins over the OS setting", () => {
	expect(isStill()).toBe(false);
	media.matches = true;
	expect(isStill()).toBe(true);
	setStill(false);
	expect(isStill()).toBe(false);
	media.matches = false;
	setStill(true);
	expect(isStill()).toBe(true);
});

test("isStill: false without a document or matchMedia", () => {
	fake("matchMedia", undefined);
	expect(isStill()).toBe(false);
	fake("document", undefined);
	expect(isStill()).toBe(false);
});

test("setStill: swaps the classes, saves the choice, and announces it", () => {
	let heard = 0;
	doc.addEventListener("motion", () => heard++);
	setStill(true);
	expect([...doc.documentElement.classList.names]).toEqual(["still"]);
	expect(storage.get("motion")).toBe("off");
	setStill(false);
	expect([...doc.documentElement.classList.names]).toEqual(["moving"]);
	expect(storage.get("motion")).toBe("on");
	expect(heard).toBe(2);
});

test("setStill: still works when storage throws", () => {
	fake("localStorage", {
		setItem: () => {
			throw new Error("blocked");
		},
	});
	let heard = 0;
	doc.addEventListener("motion", () => heard++);
	setStill(true);
	expect(isStill()).toBe(true);
	expect(heard).toBe(1);
});

test("onMotion: hears the toggle and the OS setting until cleaned up", () => {
	let heard = 0;
	const off = onMotion(() => heard++);
	setStill(true);
	prefer(true);
	expect(heard).toBe(2);
	off();
	setStill(false);
	prefer(false);
	expect(heard).toBe(2);
	expect(listeners).toBe(0);
});

test("whileLive: live exactly when visible, in a shown tab, with motion on", () => {
	const calls: boolean[] = [];
	const stop = whileLive(el, (live) => calls.push(live));
	expect(calls).toEqual([false]);

	// Every state from every other, so each transition is taken.
	const flags = [false, true];
	const states = flags.flatMap((v) => flags.flatMap((h) => flags.map((s) => ({ v, h, s }))));
	for (const from of states)
		for (const to of states)
			for (const { v, h, s } of [from, to]) {
				scroll(v);
				hide(h);
				setStill(s);
				expect(calls.at(-1)).toBe(v && !h && !s);
			}
	// It only speaks up on a change.
	expect(calls.every((live, i) => live !== calls[i - 1])).toBe(true);
	stop();
});

test("whileLive: follows the OS setting, and the latest of several queued entries", () => {
	const calls: boolean[] = [];
	whileLive(el, (live) => calls.push(live));
	scroll(false, true);
	prefer(true);
	prefer(false);
	scroll(true, false);
	expect(calls).toEqual([false, true, false, true, false]);
});

test("whileLive: nothing runs after cleanup, even entries already queued", () => {
	const calls: boolean[] = [];
	const stop = whileLive(el, (live) => calls.push(live));
	stop();
	expect(listeners).toBe(0);
	expect([...Observer.all].some((o) => o.watching)).toBe(false);
	scroll(true);
	setStill(true);
	hide(true);
	expect(calls).toEqual([false]);
});

test("playback: every reachable state keeps the rules", () => {
	const events: PlaybackEvent[] = [
		...(["visible", "midscreen", "hidden", "still"] as const).flatMap((type) => [
			{ type, on: true },
			{ type, on: false },
		]),
		{ type: "play" },
		{ type: "pause" },
	];
	const idle = { visible: false, reached: false, hidden: false, intent: "auto" } as const;
	const queue: Playback[] = [
		{ ...idle, still: false },
		{ ...idle, still: true },
	];
	const seen = new Set(queue.map((s) => JSON.stringify(s)));
	for (let s = queue.shift(); s; s = queue.shift()) {
		for (const e of events) {
			const next = playback(s, e);
			const was = isRunning(s);
			const now = isRunning(next);
			const why = JSON.stringify({ s, e, next });

			if (!next.visible || next.hidden || next.intent === "pause") expect(now, why).toBe(false);
			// Running with motion off takes an explicit play.
			if (now && next.still) expect(next.intent, why).toBe("play");
			// Only the play button overrides, and only the pause button pauses for good.
			if (next.intent === "play" && s.intent !== "play") expect(e.type, why).toBe("play");
			if (next.intent === "pause" && s.intent !== "pause") expect(e.type, why).toBe("pause");
			if (s.intent === "pause" && e.type !== "play") expect(now, why).toBe(false);
			if (e.type === "play") expect(now, why).toBe(s.visible && !s.hidden);
			if (e.type === "still" && e.on) expect(now, why).toBe(false);
			// It never starts because something got worse.
			if (!was && now && "on" in e) expect(e.on, why).toBe(e.type === "visible" || e.type === "midscreen");
			// Leaving the screen starts over, so autoplay waits for midscreen again.
			if (e.type === "visible" && !e.on) expect(next, why).toMatchObject({ reached: false });
			if (e.type === "visible" && !e.on) expect(next.intent, why).not.toBe("play");

			const key = JSON.stringify(next);
			if (!seen.has(key)) {
				seen.add(key);
				queue.push(next);
			}
		}
	}
	expect(seen.size).toBeGreaterThan(30);
});

const watchPlayer = () => {
	const ticks: number[] = [];
	const changes: boolean[] = [];
	const player = createPlayer(el, { tick: (dt) => ticks.push(dt), change: (running) => changes.push(running) });
	return { player, ticks, changes };
};

test("createPlayer: one frame is scheduled while running, and none otherwise", () => {
	const { player, changes } = watchPlayer();
	expect(frames.size).toBe(0);
	scroll(true);
	expect(frames.size).toBe(0);
	midscreen(true);
	expect(frames.size).toBe(1);
	frame(performance.now());
	expect(frames.size).toBe(1);

	for (const [off, on] of [
		[() => hide(true), () => hide(false)],
		[() => setStill(true), () => setStill(false)],
		[player.pause, player.play],
		[
			() => scroll(false),
			() => {
				scroll(true);
				midscreen(true);
			},
		],
	]) {
		off();
		expect(frames.size).toBe(0);
		on();
		expect(frames.size).toBe(1);
	}
	expect(changes).toEqual([true, ...Array.from({ length: 8 }, (_, i) => i % 2 === 1)]);
});

test("createPlayer: play overrides motion off until motion is turned off again", () => {
	setStill(true);
	const { player } = watchPlayer();
	scroll(true);
	midscreen(true);
	expect(frames.size).toBe(0);
	player.play();
	expect(frames.size).toBe(1);
	setStill(true);
	expect(frames.size).toBe(0);
});

test("createPlayer: steps are clamped, so resuming never jumps", () => {
	const { ticks } = watchPlayer();
	scroll(true);
	midscreen(true);
	const now = performance.now();
	frame(now - 1000);
	frame(now - 984);
	frame(now + 60_000);
	expect(ticks[0]).toBe(0);
	expect(ticks[1]).toBeCloseTo(0.016);
	expect(ticks[2]).toBe(0.1);
});

test("createPlayer: a tick can pause it", () => {
	const player = createPlayer(el, { tick: () => player.pause() });
	scroll(true);
	midscreen(true);
	frame(performance.now());
	expect(frames.size).toBe(0);
});

test("createPlayer: stop releases everything", () => {
	const { player, changes } = watchPlayer();
	scroll(true);
	midscreen(true);
	player.stop();
	expect(frames.size).toBe(0);
	expect(listeners).toBe(0);
	expect([...Observer.all].some((o) => o.watching)).toBe(false);
	scroll(true);
	midscreen(true);
	player.play();
	expect(frames.size).toBe(0);
	expect(changes).toEqual([true]);
});
