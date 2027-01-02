#!/usr/bin/env bun
// Deterministic browser smoke checks for the built site. The server is local and
// every connection which could leave the machine is either fulfilled locally or
// replaced with a pending browser fake.

import { statSync } from "node:fs";
import { availableParallelism } from "node:os";
import { resolve, sep } from "node:path";

const root = resolve(import.meta.dir, "..");
const dist = resolve(root, "dist");
const nodePath = process.env.PLAYWRIGHT_NODE_PATH;
if (!nodePath) throw new Error("PLAYWRIGHT_NODE_PATH is unset. Run inside the browser shell (nix develop .#browser).");

const { chromium } = await import(`${nodePath}/playwright`);

const PAGES = [
	"/",
	"/demo",
	"/huh",
	"/boy",
	"/fleet",
	"/voice",
	"/watch?project=demo&name=bbb.hang",
	"/publish",
	"/robotics",
	"/ai",
	"/distribution",
	"/contribution",
	"/interactive",
	"/conferencing",
	"/blog",
	"/blog/rind",
	"/blog/2027",
	"/blog/webrtc-is-still-the-problem",
] as const;
const DEMOS: Partial<Record<(typeof PAGES)[number], string>> = {
	"/": "moq-cat",
	"/demo": "moq-cat",
	"/boy": "moq-boy",
	"/fleet": "moq-fleet",
	"/voice": "moq-voice",
	"/blog/webrtc-is-still-the-problem": "moq-voice",
};
const NO_TRANSPORT_PAGES = new Set([
	"/",
	"/demo",
	"/huh",
	"/robotics",
	"/ai",
	"/distribution",
	"/contribution",
	"/interactive",
	"/conferencing",
	"/blog",
	"/blog/rind",
	"/blog/2027",
]);
const VIEWPORTS = [
	{ name: "desktop", width: 1280, height: 800 },
	{ name: "mobile", width: 390, height: 844 },
] as const;
// Longest-first (LPT) scheduling: launch the four desktop stateful pages first so they
// never sit in the straggler tail of the worker pool.
const PRIORITY_PAGES: readonly (typeof PAGES)[number][] = [
	"/blog/webrtc-is-still-the-problem",
	"/blog/rind",
	"/",
	"/huh",
];
const EXTERNAL_HOSTS = new Set([
	"api.github.com",
	"discord.com",
	"cdn.kixel.ai",
	"moq.pub",
	"moq.watch",
	"challenges.cloudflare.com",
]);
const RELAY_HOSTS = new Set(["cdn.kixel.ai"]);

type SmokeState = {
	webSockets: string[];
	webSocketStreams: string[];
	webTransports: string[];
	media: string[];
	activeAnimationFrames: Set<number>;
};
type ConsoleMessage = { type(): string; text(): string };
type RequestFailure = { errorText?: string } | null;
type PageRequest = { url(): string; failure(): RequestFailure };
type PageResponse = { url(): string; status(): number };
type Route = { request(): PageRequest; continue(): Promise<void>; fulfill(options: unknown): Promise<void> };

const stateScript = () => {
	// Chromium reports a Permissions Policy console error for the deprecated unload
	// event used by the reconnect helper. Page teardown is outside this smoke gate.
	const addEventListener = window.addEventListener.bind(window);
	window.addEventListener = ((type: string, ...args: unknown[]) => {
		if (type === "unload") return;
		return addEventListener(type, ...(args as [EventListenerOrEventListenerObject, AddEventListenerOptions?]));
	}) as typeof window.addEventListener;
	const state: SmokeState = {
		webSockets: [],
		webSocketStreams: [],
		webTransports: [],
		media: [],
		activeAnimationFrames: new Set(),
	};
	const originalWebSocket = window.WebSocket;
	class PendingWebSocket {
		static readonly CONNECTING = 0;
		static readonly OPEN = 1;
		static readonly CLOSING = 2;
		static readonly CLOSED = 3;
		readonly CONNECTING = 0;
		readonly OPEN = 1;
		readonly CLOSING = 2;
		readonly CLOSED = 3;
		binaryType: BinaryType = "blob";
		bufferedAmount = 0;
		protocol = "";
		readyState = 0;
		onclose: ((event: CloseEvent) => void) | null = null;
		onerror: ((event: Event) => void) | null = null;
		onmessage: ((event: MessageEvent) => void) | null = null;
		onopen: ((event: Event) => void) | null = null;
		constructor(url: string | URL) {
			state.webSockets.push(String(url));
		}
		addEventListener() {}
		removeEventListener() {}
		send() {}
		close() {
			this.readyState = 3;
		}
	}
	window.WebSocket = PendingWebSocket as unknown as typeof originalWebSocket;

	class PendingWebSocketStream {
		readonly url: string;
		readonly opened = new Promise<never>(() => {});
		readonly closed = new Promise<never>(() => {});
		constructor(url: string | URL) {
			this.url = String(url);
			state.webSocketStreams.push(this.url);
		}
		close() {}
	}
	Object.defineProperty(window, "WebSocketStream", { configurable: true, value: PendingWebSocketStream });

	class PendingWebTransport {
		readonly ready = new Promise<void>(() => {});
		readonly closed = new Promise<void>(() => {});
		readonly datagrams = {
			readable: new ReadableStream<Uint8Array>({}),
			writable: new WritableStream<Uint8Array>({}),
		};
		readonly incomingBidirectionalStreams = new ReadableStream<unknown>({});
		readonly incomingUnidirectionalStreams = new ReadableStream<unknown>({});
		constructor(url: string | URL) {
			state.webTransports.push(String(url));
		}
		createBidirectionalStream() {
			return new Promise<unknown>(() => {});
		}
		createUnidirectionalStream() {
			return new Promise<unknown>(() => {});
		}
		close() {}
		stop() {}
	}
	Object.defineProperty(window, "WebTransport", { configurable: true, value: PendingWebTransport });

	const mediaDevices = navigator.mediaDevices ?? ({} as MediaDevices);
	for (const name of ["getUserMedia", "getDisplayMedia"] as const) {
		Object.defineProperty(mediaDevices, name, {
			configurable: true,
			value: (..._args: unknown[]) => {
				state.media.push(name);
				return Promise.reject(new DOMException("capture is disabled in smoke tests", "NotAllowedError"));
			},
		});
	}
	Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: mediaDevices });

	const originalRequestAnimationFrame = window.requestAnimationFrame.bind(window);
	const originalCancelAnimationFrame = window.cancelAnimationFrame.bind(window);
	window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
		let id = 0;
		id = originalRequestAnimationFrame((time) => {
			state.activeAnimationFrames.delete(id);
			callback(time);
		});
		state.activeAnimationFrames.add(id);
		return id;
	}) as typeof window.requestAnimationFrame;
	window.cancelAnimationFrame = ((id: number) => {
		state.activeAnimationFrames.delete(id);
		originalCancelAnimationFrame(id);
	}) as typeof window.cancelAnimationFrame;

	Object.defineProperty(window, "__moqSmoke", { configurable: true, value: state });
};

declare global {
	interface Window {
		__moqSmoke: SmokeState;
	}
}

const MIME: Record<string, string> = {
	".avif": "image/avif",
	".css": "text/css; charset=utf-8",
	".gif": "image/gif",
	".html": "text/html; charset=utf-8",
	".ico": "image/x-icon",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".js": "text/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".png": "image/png",
	".svg": "image/svg+xml",
	".txt": "text/plain; charset=utf-8",
	".wasm": "application/wasm",
	".webp": "image/webp",
	".woff": "font/woff",
	".woff2": "font/woff2",
};

function staticPath(pathname: string): string | undefined {
	let path: string;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		return;
	}
	if (!path.startsWith("/")) return;
	const relative = path.slice(1);
	const candidates = [relative, `${relative.replace(/\/$/, "")}/index.html`, `${relative}.html`];
	for (const candidate of candidates) {
		const file = resolve(dist, candidate || "index.html");
		if (!file.startsWith(dist + sep) && file !== dist) continue;
		if (statSafe(file)?.isFile()) return file;
	}
}

function statSafe(path: string) {
	try {
		return statSync(path);
	} catch {
		return undefined;
	}
}

const server = Bun.serve({
	port: 0,
	fetch(request) {
		const file = staticPath(new URL(request.url).pathname);
		if (!file) return new Response("Not found", { status: 404 });
		const suffix = file.slice(file.lastIndexOf("."));
		return new Response(Bun.file(file), {
			headers: { "content-type": MIME[suffix] ?? "application/octet-stream" },
		});
	},
});
const origin = new URL(server.url);

function externalResponse(url: URL): { body: string; contentType: string } {
	if (EXTERNAL_HOSTS.has(url.hostname)) {
		if (url.hostname === "api.github.com")
			return { body: JSON.stringify({ stargazers_count: 0 }), contentType: "application/json" };
		if (url.hostname === "discord.com")
			return { body: JSON.stringify({ approximate_member_count: 0 }), contentType: "application/json" };
		if (url.hostname === "challenges.cloudflare.com") {
			return {
				body: "window.turnstile={render(){return 'smoke';},remove(){}};",
				contentType: "text/javascript",
			};
		}
		return { body: "<!doctype html><title>smoke iframe</title>", contentType: "text/html" };
	}
	if (url.pathname.endsWith(".css") || url.hostname === "fonts.googleapis.com")
		return { body: "", contentType: "text/css" };
	if (url.pathname.endsWith(".js")) return { body: "", contentType: "text/javascript" };
	return { body: "<!doctype html><title>smoke iframe</title>", contentType: "text/html" };
}

function failure(name: string, reason: unknown): never {
	throw new Error(`${name}: ${reason instanceof Error ? reason.message : String(reason)}`);
}

function jobRank(viewport: (typeof VIEWPORTS)[number], path: (typeof PAGES)[number]): number {
	const index = PRIORITY_PAGES.indexOf(path);
	if (viewport.name === "desktop" && index !== -1) return index;
	if (path === "/publish") return PRIORITY_PAGES.length;
	if (path in DEMOS || path.startsWith("/watch?")) return PRIORITY_PAGES.length + 1;
	return PRIORITY_PAGES.length + 2;
}

const jobs = VIEWPORTS.flatMap((viewport) => PAGES.map((path) => ({ viewport, path }))).sort(
	(a, b) => jobRank(a.viewport, a.path) - jobRank(b.viewport, b.path),
);
const concurrency = Math.max(1, Math.min(jobs.length, availableParallelism(), 8));

const browser = await chromium.launch({ headless: true });

async function checkPage(viewport: (typeof VIEWPORTS)[number], path: (typeof PAGES)[number]) {
	const name = `${viewport.name} ${path}`;
	const context = await browser.newContext({ viewport });
	try {
		const page = await context.newPage();
		const consoleErrors: string[] = [];
		const pageErrors: string[] = [];
		const failedResources: string[] = [];
		const failedRequests: string[] = [];
		const relayRequests: string[] = [];
		page.on("pageerror", (error: Error) => pageErrors.push(error.message));
		page.on("console", (message: ConsoleMessage) => {
			if (message.type() === "error") consoleErrors.push(message.text());
		});
		page.on("request", (request: PageRequest) => {
			const url = new URL(request.url());
			if (RELAY_HOSTS.has(url.hostname)) relayRequests.push(request.url());
		});
		page.on("requestfailed", (request: PageRequest) =>
			failedRequests.push(`${request.url()} (${request.failure()?.errorText ?? "failed"})`),
		);
		page.on("response", (response: PageResponse) => {
			const url = new URL(response.url());
			if (url.origin === origin.origin && response.status() >= 400)
				failedResources.push(`${response.status()} ${response.url()}`);
		});
		await page.addInitScript(stateScript);
		await page.route("**/*", async (route: Route) => {
			const url = new URL(route.request().url());
			if (url.origin === origin.origin) return route.continue();
			const response = externalResponse(url);
			return route.fulfill({ status: 200, body: response.body, contentType: response.contentType });
		});
		await page.goto(new URL(path, origin).href, { waitUntil: "load" });
		await page.evaluate(() => document.fonts.ready);
		const demo = DEMOS[path];
		if (demo) {
			await page.waitForFunction((tag: string) => document.querySelector(tag)?.shadowRoot?.childElementCount, demo);
		}
		if (path.startsWith("/watch?")) await page.locator('iframe[title="MoQ player"]').waitFor();
		if (path === "/publish") {
			await page.waitForFunction(() => customElements.get("moq-publish-support"));
		}
		await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

		const layout = await page.evaluate(() => {
			const rect = (element: Element) => element.getBoundingClientRect();
			const intersects = (a: DOMRect, b: DOMRect) =>
				a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
			const cat = document.querySelector("footer .cat");
			const catRect = cat ? rect(cat) : undefined;
			const navOverlap = catRect
				? [...document.querySelectorAll("nav")].some((nav) => {
						const navRect = rect(nav);
						return navRect.width > 0 && navRect.height > 0 && intersects(catRect, navRect);
					})
				: false;
			return {
				horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
				navOverlap,
			};
		});
		if (layout.horizontalOverflow) failure(name, "horizontal overflow");
		if (layout.navOverlap) failure(name, "footer cat overlaps navigation");

		if (NO_TRANSPORT_PAGES.has(path)) {
			const transport = await page.evaluate(() => ({
				webSockets: window.__moqSmoke.webSockets,
				webSocketStreams: window.__moqSmoke.webSocketStreams,
				webTransports: window.__moqSmoke.webTransports,
			}));
			if (
				transport.webSockets.length ||
				transport.webSocketStreams.length ||
				transport.webTransports.length ||
				relayRequests.length
			) {
				failure(name, `opened transport on non-player page ${JSON.stringify({ transport, relayRequests })}`);
			}
		}

		const capture = await page.evaluate(() => window.__moqSmoke.media);
		if (capture.length) failure(name, `capture before click ${capture.join(", ")}`);

		if (path === "/publish") {
			const iframe = page.locator('iframe[title="MoQ publisher"]');
			if ((await iframe.count()) !== 1) failure(name, "hosted publisher iframe did not mount cleanly");
			if (new URL((await iframe.getAttribute("src")) ?? "", origin).hostname !== "moq.pub") {
				failure(name, "hosted publisher iframe has an unexpected source");
			}
		}

		const center = (selector: string, index = 0) =>
			page
				.locator(selector)
				.nth(index)
				.evaluate((element: Element) => element.scrollIntoView({ block: "center", behavior: "instant" }));

		// Stateful motion/reload/diagram loops exercise viewport-independent JS state machines via DOM .click();
		// run them on desktop only, while mobile still scrolls below-the-fold client:visible figures into view
		// once so narrow-canvas hydration errors are still caught without repeating pause/play loops.
		if (viewport.name === "desktop") {
			const toggleMotion = () =>
				page.evaluate(() => {
					const toggle = document.querySelector<HTMLButtonElement>("[data-motion-toggle]");
					if (!toggle) throw new Error("motion toggle is missing");
					toggle.click();
					return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
				});
			const pauseMotion = async (what: string) => {
				await toggleMotion();
				const paused = await page.evaluate(() => ({
					still: document.documentElement.classList.contains("still"),
					frames: window.__moqSmoke.activeAnimationFrames.size,
					videos: [...document.querySelectorAll("video")].filter((video) => !video.paused).length,
				}));
				if (!paused.still || paused.frames || paused.videos)
					failure(name, `motion did not pause ${what} cleanly ${JSON.stringify(paused)}`);
			};

			if (path === "/" || path === "/huh") {
				await page.waitForFunction(
					() =>
						window.__moqSmoke.activeAnimationFrames.size > 0 ||
						[...document.querySelectorAll("video")].some((video) => !video.paused),
				);
				const before = await page.evaluate(() => ({
					frames: window.__moqSmoke.activeAnimationFrames.size,
					videos: [...document.querySelectorAll("video")].filter((video) => !video.paused).length,
				}));
				if (!before.frames && !before.videos) failure(name, "motion test found no active canvas loop or meme video");
				await pauseMotion("the page");
				await page.reload({ waitUntil: "load" });
				await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
				if (!(await page.locator("html").evaluate((html: HTMLElement) => html.classList.contains("still")))) {
					failure(name, "motion choice did not persist across reload");
				}
			}

			if (path === "/blog/rind") {
				// <Quic>, the one figure here that loops forever.
				await center(".rind-fig .lanes");
				await page.waitForFunction(() => window.__moqSmoke.activeAnimationFrames.size > 0);
				await pauseMotion("<Quic>");
				await toggleMotion();
				await page.waitForFunction(() => window.__moqSmoke.activeAnimationFrames.size > 0);

				// Turning motion off finishes <Build>'s race, even one already stopped offscreen.
				await center(".rind-fig .race");
				await page.locator(".race .bar:not(.done)").first().waitFor();
				await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
				await page.waitForFunction(() => window.__moqSmoke.activeAnimationFrames.size === 0);
				await pauseMotion("<Build>");
				const racing = await page.locator(".race .bar:not(.done)").count();
				if (racing) failure(name, `motion off left ${racing} of <Build>'s racers partway`);
				await toggleMotion();

				// <Quic> also stops once offscreen, with the clip playing by itself instead.
				await center("button.meme video");
				await page.waitForFunction(
					() =>
						window.__moqSmoke.activeAnimationFrames.size === 0 &&
						document.querySelector<HTMLVideoElement>("button.meme video")?.paused === false,
				);
				await pauseMotion("the meme video");
			}

			if (path === "/blog/webrtc-is-still-the-problem") {
				const diagrams = page.locator('figure:has(> [role="slider"])');
				const button = (index: number, label: string) => diagrams.nth(index).locator(`button[aria-label="${label}"]`);
				const count = await diagrams.count();
				if (count !== 7) failure(name, `expected 7 voice diagrams, found ${count}`);
				for (let i = 0; i < count; i++) {
					if (i > 0) await toggleMotion();
					await center('figure:has(> [role="slider"])', i);
					await button(i, "Pause").waitFor();
					await pauseMotion(`voice diagram ${i + 1}`);
					await button(i, "Play").waitFor();
				}

				// A diagram's own play button still works with motion off, until it leaves the screen.
				await button(count - 1, "Play").click();
				await button(count - 1, "Pause").waitFor();
				await page.waitForFunction(() => window.__moqSmoke.activeAnimationFrames.size > 0);
				await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
				await page.waitForFunction(() => window.__moqSmoke.activeAnimationFrames.size === 0);
			}
		} else if (path === "/blog/rind") {
			await center(".rind-fig .lanes");
			await page.waitForFunction(() => window.__moqSmoke.activeAnimationFrames.size > 0);
			await center(".rind-fig .race");
			await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
		} else if (path === "/blog/webrtc-is-still-the-problem") {
			const diagrams = page.locator('figure:has(> [role="slider"])');
			const count = await diagrams.count();
			if (count !== 7) failure(name, `expected 7 voice diagrams, found ${count}`);
			for (let i = 0; i < count; i++) {
				await center('figure:has(> [role="slider"])', i);
				await diagrams.nth(i).locator('button[aria-label="Pause"]').waitFor();
			}
		}

		await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
		if (pageErrors.length) failure(name, `pageerror ${pageErrors.join("; ")}`);
		if (consoleErrors.length)
			failure(name, `console.error ${consoleErrors.join("; ")} requests=${failedRequests.join("; ")}`);
		if (failedResources.length) failure(name, `failed same-origin resource ${failedResources.join("; ")}`);
		console.log(`ok ${name}`);
	} catch (error) {
		failure(name, error);
	} finally {
		await context.close();
	}
}

try {
	let next = 0;
	const errors: Error[] = [];
	const worker = async () => {
		while (errors.length === 0) {
			const job = jobs[next++];
			if (!job) return;
			try {
				await checkPage(job.viewport, job.path);
			} catch (error) {
				errors.push(error instanceof Error ? error : new Error(String(error)));
			}
		}
	};
	await Promise.all(Array.from({ length: concurrency }, worker));
	if (errors.length) {
		throw errors.length === 1 ? errors[0] : new Error(errors.map((error) => error.message).join("\n"));
	}
} finally {
	await browser.close();
	server.stop();
}
