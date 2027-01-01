#!/usr/bin/env bun
// Deterministic browser smoke checks for the built site. The server is local and
// every connection which could leave the machine is either fulfilled locally or
// replaced with a pending browser fake.

import { readFileSync, statSync } from "node:fs";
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
	"/carla",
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
	"/carla": "moq-carla",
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
const EXTERNAL_HOSTS = new Set([
	"api.github.com",
	"discord.com",
	"cdn.kixel.ai",
	"kixel.ai",
	"moq.pub",
	"moq.watch",
	"challenges.cloudflare.com",
]);
// The demos <KixelEmbed> frames in /blog/2027, and the height their stand-ins report.
const KIXEL_EMBEDS = ["https://kixel.ai/embed/globe", "https://kixel.ai/embed/simulator"];
const KIXEL_HEIGHT = 777;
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
type EmbedFrame = {
	url(): string;
	evaluate(run: () => unknown): Promise<unknown>;
	waitForFunction(run: (count: number) => boolean, count: number, options: { polling: number }): Promise<unknown>;
};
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
		received: unknown[]; // in a KIXEL_EMBEDS stand-in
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
	async fetch(request) {
		const file = staticPath(new URL(request.url).pathname);
		if (!file) return new Response("Not found", { status: 404 });
		const suffix = file.slice(file.lastIndexOf("."));
		return new Response(readFileSync(file), {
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
		if (KIXEL_EMBEDS.includes(url.href)) {
			return {
				body: `<!doctype html><title>smoke embed</title><script>
					window.received = [];
					addEventListener("message", ({ source, data }) => source === parent && received.push(data));
					parent.postMessage({ kixel: { height: ${KIXEL_HEIGHT} } }, "*");
				</script>`,
				contentType: "text/html",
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

const browser = await chromium.launch({ headless: true });
try {
	for (const viewport of VIEWPORTS) {
		for (const path of PAGES) {
			const name = `${viewport.name} ${path}`;
			const page = await browser.newPage({ viewport });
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
			try {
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

				const checkQuiet = async () => {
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
				};
				await checkQuiet();

				if (path === "/publish") {
					const iframe = page.locator('iframe[title="MoQ publisher"]');
					if ((await iframe.count()) !== 1) failure(name, "hosted publisher iframe did not mount cleanly");
					if (new URL((await iframe.getAttribute("src")) ?? "", origin).hostname !== "moq.pub") {
						failure(name, "hosted publisher iframe has an unexpected source");
					}
				}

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

				const center = (selector: string, index = 0) =>
					page
						.locator(selector)
						.nth(index)
						.evaluate((element: Element) => element.scrollIntoView({ block: "center", behavior: "instant" }));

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

				if (path === "/blog/2027") {
					const frames: EmbedFrame[] = [];
					for (const [i, src] of KIXEL_EMBEDS.entries()) {
						await center(".kixel-embed", i);
						const embed = page.locator(".kixel-embed").nth(i);
						await embed.and(page.locator(".live")).waitFor();
						const frame: EmbedFrame = await (await embed.locator("iframe").elementHandle()).contentFrame();
						if (frame.url() !== src) failure(name, `embed ${i + 1} framed ${frame.url()}, not ${src}`);
						if (await embed.locator("iframe").evaluate((iframe: HTMLIFrameElement) => iframe.inert))
							failure(name, `${src} is live but still inert`);
						const height = await embed.evaluate((element: HTMLElement) =>
							element.dataset.fit === "true" ? element.offsetHeight : undefined,
						);
						if (height !== undefined && height !== KIXEL_HEIGHT)
							failure(name, `${src} asked for ${KIXEL_HEIGHT}px and got ${height}px`);
						frames.push(frame);
					}
					if ((await page.locator(".kixel-embed").count()) !== frames.length)
						failure(name, `expected ${frames.length} embeds`);

					// Each hears its state once live, then each change to the OS setting or the site's toggle.
					const expected: unknown[] = [];
					const hears = async (paused: boolean) => {
						expected.push({ kixel: { paused } });
						for (const frame of frames) {
							// On a timer, as an offscreen frame gets no animation frames. A timeout fails below with what it heard.
							await frame
								.waitForFunction((count: number) => window.received.length >= count, expected.length, { polling: 50 })
								.catch(() => {});
							const received = JSON.stringify(await frame.evaluate(() => window.received));
							if (received !== JSON.stringify(expected))
								failure(name, `${frame.url()} heard ${received}, not ${JSON.stringify(expected)}`);
						}
					};
					await hears(false);
					await page.emulateMedia({ reducedMotion: "reduce" });
					await hears(true);
					await page.emulateMedia({ reducedMotion: "no-preference" });
					await hears(false);
					await pauseMotion("the embeds");
					await hears(true);
					await toggleMotion();
					await hears(false);

					// Again, now that both are live and resized.
					await checkQuiet();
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

				await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
				if (pageErrors.length) failure(name, `pageerror ${pageErrors.join("; ")}`);
				if (consoleErrors.length)
					failure(name, `console.error ${consoleErrors.join("; ")} requests=${failedRequests.join("; ")}`);
				if (failedResources.length) failure(name, `failed same-origin resource ${failedResources.join("; ")}`);
				console.log(`ok ${name}`);
			} catch (error) {
				failure(name, error);
			} finally {
				await page.close();
			}
		}
	}
} finally {
	await browser.close();
	server.stop();
}
