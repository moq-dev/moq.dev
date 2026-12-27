// Talk to the self-hosted Pipecat voice agent over MoQ, on the voice demo's own relay
// project. A call passes Turnstile and gets a token from POST /voice/token
// (worker/voice.ts) that reaches only its own broadcasts (src/lib/voice.ts): <moq-publish> sends
// the mic to the caller broadcast, <moq-watch> plays the agent's reply, and RTVI rides a
// `transcript.json.z` side track in each direction. A hidden <moq-watch> follows the public status
// broadcast for live capacity.
import * as Json from "@moq/json";
import { Clock, MediaClock, Net, assets as publishAssets, Signals } from "@moq/publish";
import "@moq/publish/element";
import type MoqPublish from "@moq/publish/element";
import { assets as watchAssets } from "@moq/watch";
import "@moq/watch/element";
import type MoqWatch from "@moq/watch/element";
import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import * as Voice from "../lib/voice";
import { type AgentRecord, CallLog, Timeline } from "./voice/call";
import Cat from "./voice/cat";
import Transcript, { type Turn } from "./voice/transcript";

// Load the worklets the build emits to /assets/ rather than blob: URLs.
publishAssets("/assets/");
watchAssets("/assets/");

type Turnstile = {
	render: (
		container: HTMLElement,
		options: {
			sitekey: string;
			theme: "dark";
			size: "flexible";
			callback: (token: string) => void;
			"error-callback": () => void;
			"expired-callback": () => void;
		},
	) => string;
	remove: (widgetId: string) => void;
};

declare global {
	interface Window {
		turnstile?: Turnstile;
	}
}

// An RTVI message as it travels on a transcript track. A reconnect on either side replays the
// whole log, so each side numbers its records (`seq`, per publisher `epoch`) and the reader drops
// what it has already seen.
type Message = {
	label: string;
	type: string;
	id?: string;
	data?: Record<string, unknown>;
	seq?: number;
	epoch?: string;
};

// Snapshot published on the status broadcast.
type AgentStatus = {
	active: number;
	max: number;
	busy: boolean;
	budget_exhausted: boolean;
	max_duration_secs: number;
};

// Unset where the demo isn't set up, which the page says instead of offering a call.
const PROJECT = import.meta.env.PUBLIC_VOICE_PROJECT;
const UNCONFIGURED = "The voice demo isn't set up on this site.";
const SITE_KEY = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY;
const RELAY = import.meta.env.PUBLIC_VOICE_RELAY_URL;
const RELAY_URL = PROJECT && RELAY ? new URL(`/${PROJECT}`, RELAY) : undefined;
const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

// The agent subscribes to this fixed-name track on our broadcast and publishes its own beside
// its audio. Neither is in the catalog.
const RTVI_TRACK = "transcript.json.z";
// The agent's own measurements of the call, a window of records.
const TIMELINE_TRACK = "voice.json";
const RTVI_VERSION = "2.1.0";

const DEFAULT_MAX_DURATION_SECS = 300;
// How long to wait for the worker to announce our reply broadcast after we start publishing.
const PICKUP_TIMEOUT_MS = 20_000;
// A hangup this close to the limit is the limit: the agent stops at its own start time, which
// lands slightly before our pickup.
const LIMIT_SLACK_SECS = 15;
// How long a live call waits for the agent's broadcast to come back before calling it dropped:
// long enough to ride out a relay reconnect, short of leaving a dead call looking live.
const RECONNECT_GRACE_MS = 5_000;
// How soon to read the status again after a read fails, doubling up to the max.
const STATUS_RETRY_MS = 1_000;
const STATUS_RETRY_MAX_MS = 30_000;

function parseAgentStatus(raw: unknown): AgentStatus | undefined {
	if (!raw || typeof raw !== "object") return undefined;
	const obj = raw as Record<string, unknown>;
	if (
		typeof obj.active !== "number" ||
		typeof obj.max !== "number" ||
		typeof obj.busy !== "boolean" ||
		typeof obj.budget_exhausted !== "boolean" ||
		typeof obj.max_duration_secs !== "number"
	) {
		return undefined;
	}
	return {
		active: obj.active,
		max: obj.max,
		busy: obj.busy,
		budget_exhausted: obj.budget_exhausted,
		max_duration_secs: obj.max_duration_secs,
	};
}

// What POST /voice/token answered, checked before its token goes anywhere.
function parseTicket(raw: unknown): Voice.Ticket {
	const ticket = raw as Partial<Voice.Ticket> | undefined;
	if (
		!ticket ||
		!PROJECT ||
		ticket.project !== PROJECT ||
		typeof ticket.id !== "string" ||
		!Voice.SESSION_ID.test(ticket.id) ||
		typeof ticket.token !== "string" ||
		!ticket.token
	)
		throw new Error("Invalid voice ticket.");
	return ticket as Voice.Ticket;
}

type Outcome =
	| "unavailable"
	| "challenge"
	| "rate_limited"
	| "offline"
	| "busy"
	| "daily_budget"
	| "unsupported"
	| "microphone"
	| "no_microphone"
	| "no_pickup"
	| "dropped"
	| "time_up";

const OUTCOMES: Record<Outcome, string> = {
	unavailable: "The demo is broken on our end. Try again in a bit.",
	challenge: "The bot check didn't pass. Try again.",
	rate_limited: "Too many calls from your network. Try again in a minute.",
	offline: "The self-hosted voice agent is offline right now.",
	busy: "Every line is busy. Try again in a few minutes.",
	daily_budget: "We're out of AI minutes for today. Come back tomorrow (UTC).",
	unsupported: "This browser can't run the demo. Try a current Chrome, Safari, or Firefox.",
	microphone: "No microphone access. Allow it in your browser's site settings, then try again.",
	no_microphone: "No microphone found. Plug one in and try again.",
	no_pickup: "Nobody picked up. Try again in a minute.",
	dropped: "The call dropped. Try again.",
	time_up: "Time is up. That's the demo.",
};

// Everything one dialed call holds beyond its lifecycle state.
type Call = {
	url: URL;
	ticket: Voice.Ticket;
	maxDurationSecs: number;
	epoch: string;
	messages: Message[];
	producer?: Json.Stream.Producer<Message>;
	log: CallLog;
};

// The call lifecycle. Every async step checks that the state it started from is still current, so
// one that resumes after Stop backs out, and each state's timers live in an effect that clears them
// when the state changes.
type State =
	| { kind: "idle"; outcome?: Outcome }
	| { kind: "checking" }
	| { kind: "challenge" }
	| { kind: "minting" }
	| { kind: "dialing"; call: Call }
	| { kind: "live"; call: Call; liveAt: number };

let turnstilePromise: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
	if (window.turnstile) return Promise.resolve(window.turnstile);
	turnstilePromise ??= new Promise((resolve, reject) => {
		const script = document.createElement("script");
		script.src = TURNSTILE_SCRIPT;
		script.async = true;
		script.addEventListener(
			"load",
			() => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile has no browser API."))),
			{ once: true },
		);
		script.addEventListener(
			"error",
			() => {
				turnstilePromise = undefined;
				script.remove();
				reject(new Error("Turnstile failed to load."));
			},
			{ once: true },
		);
		document.head.append(script);
	});
	return turnstilePromise;
}

// Opus falls back to a WASM polyfill and the relay to WebSocket, so the hard requirements are a
// secure context, capture, and an audio worklet.
function supported(): boolean {
	return (
		window.isSecureContext &&
		typeof navigator.mediaDevices?.getUserMedia === "function" &&
		typeof AudioWorkletNode !== "undefined" &&
		typeof WebAssembly !== "undefined"
	);
}

// Ask before the bot check, so a refused prompt costs no token from the caller's rate limit.
async function probeMicrophone(): Promise<Outcome | undefined> {
	try {
		const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		for (const track of stream.getTracks()) track.stop();
		return undefined;
	} catch (err) {
		const name = err instanceof DOMException ? err.name : "";
		return name === "NotFoundError" || name === "OverconstrainedError" ? "no_microphone" : "microphone";
	}
}

function refusal(body: unknown): Outcome {
	const error = (body as { error?: unknown } | undefined)?.error;
	return error === "challenge" || error === "rate_limited" ? error : "unavailable";
}

// Why the agent can't take a call right now, if it can't.
function unavailable(state: AgentStatus | undefined): Outcome | undefined {
	if (!state) return "offline";
	if (state.budget_exhausted) return "daily_budget";
	if (state.busy) return "busy";
	return undefined;
}

function clock(secs: number): string {
	return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}

export default function VoiceDemo() {
	const [state, setState] = createSignal<State>({ kind: "idle" });
	const [agentStatus, setAgentStatus] = createSignal<AgentStatus>();
	const [relayConnected, setRelayConnected] = createSignal(false);
	const [transcript, setTranscript] = createSignal<Turn[]>([]);
	// The agent's decoded audio, before volume, for the cat to lip-sync to.
	const [voice, setVoice] = createSignal<AudioNode>();
	// The last call's measurements, kept after it ends so the reader can look them over.
	const [log, setLog] = createSignal<CallLog>();
	// Ticks once a second during a live call, for the countdown.
	const [now, setNow] = createSignal(0);
	let turnstileContainer!: HTMLDivElement;

	// The dialed call, the same object from dialing through live, so its elements mount once.
	const call = createMemo(() => {
		const s = state();
		return s.kind === "dialing" || s.kind === "live" ? s.call : undefined;
	});

	const send = (call: Call, message: Message) => {
		const record = { ...message, seq: call.messages.length, epoch: call.epoch };
		call.messages.push(record);
		call.producer?.append(record, Net.Time.Timestamp.unscaled(0n));
	};

	// End whatever is in progress and show why. `undefined` is the reader's own Stop.
	const finish = (why: Outcome | undefined) => {
		const ending = call();
		// The agent hangs up at once on this, instead of waiting for us to redial. Unmounting right
		// after is safe: the cleanly finished track still goes out, since closing the connection
		// drains it rather than cutting it off.
		if (ending) send(ending, { label: "moq-transport", type: "session-ending" });
		setState({ kind: "idle", outcome: why });
	};

	const stop = () => {
		if (state().kind !== "idle") finish(undefined);
	};
	onCleanup(stop);

	const start = async () => {
		if (state().kind !== "idle") return;
		setTranscript([]);
		const busy = unavailable(agentStatus());
		if (busy) return finish(busy);
		if (!supported()) return finish("unsupported");

		const checking: State = { kind: "checking" };
		setState(checking);
		const mic = await probeMicrophone();
		if (state() !== checking) return;
		if (mic) return finish(mic);
		setState({ kind: "challenge" });
	};

	// The bot check, shown while it runs and removed with the state.
	createEffect(() => {
		const challenge = state();
		if (challenge.kind !== "challenge" || !SITE_KEY) return;
		let widget: { api: Turnstile; id: string } | undefined;
		onCleanup(() => widget?.api.remove(widget.id));
		loadTurnstile().then(
			(api) => {
				if (state() !== challenge) return;
				const id = api.render(turnstileContainer, {
					sitekey: SITE_KEY,
					theme: "dark",
					size: "flexible",
					callback: (token) => {
						if (state() === challenge) void dial(token);
					},
					"error-callback": () => state() === challenge && finish("challenge"),
					"expired-callback": () => state() === challenge && finish("challenge"),
				});
				widget = { api, id };
			},
			() => state() === challenge && finish("challenge"),
		);
	});

	const dial = async (challenge: string) => {
		const minting: State = { kind: "minting" };
		setState(minting);
		let ticket: Voice.Ticket;
		try {
			const res = await fetch("/voice/token", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ challenge }),
			});
			if (state() !== minting) return;
			if (!res.ok) return finish(refusal(await res.json().catch(() => undefined)));
			ticket = parseTicket(await res.json());
		} catch (err) {
			console.error("voice: no ticket", err);
			if (state() === minting) finish("unavailable");
			return;
		}
		if (state() !== minting || !RELAY_URL) return;

		const latest = agentStatus();
		const busy = unavailable(latest);
		if (busy) return finish(busy);

		const url = new URL(RELAY_URL);
		url.searchParams.set("jwt", ticket.token);
		const epoch = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join(
			"",
		);
		const next: Call = {
			url,
			ticket,
			maxDurationSecs: latest?.max_duration_secs || DEFAULT_MAX_DURATION_SECS,
			epoch,
			messages: [],
			log: new CallLog(),
		};
		setLog(next.log);
		// Queued until the publisher's broadcast exists, so the agent reads it first.
		send(next, {
			label: "rtvi-ai",
			type: "client-ready",
			id: crypto.randomUUID(),
			data: { version: RTVI_VERSION, about: { library: "moq.dev" } },
		});
		setState({ kind: "dialing", call: next });
	};

	// Each call state's clocks: the pickup deadline while dialing, the time limit and countdown once live.
	createEffect(() => {
		const s = state();
		if (s.kind === "dialing") {
			const timer = setTimeout(() => finish(unavailable(agentStatus()) ?? "no_pickup"), PICKUP_TIMEOUT_MS);
			onCleanup(() => clearTimeout(timer));
		} else if (s.kind === "live") {
			const limit = setTimeout(() => finish("time_up"), s.call.maxDurationSecs * 1000);
			setNow(performance.now());
			const ticker = setInterval(() => setNow(performance.now()), 1000);
			onCleanup(() => {
				clearTimeout(limit);
				clearInterval(ticker);
			});
		}
	});

	const remaining = () => {
		const s = state();
		if (s.kind !== "live") return undefined;
		return Math.max(0, Math.ceil(s.call.maxDurationSecs - (Math.max(now(), s.liveAt) - s.liveAt) / 1000));
	};

	// The agent's broadcast appearing is the pickup we can hear.
	const onPickup = (dialed: Call) => {
		const s = state();
		if (s.kind === "dialing" && s.call === dialed) setState({ kind: "live", call: dialed, liveAt: performance.now() });
	};

	const hangup = (ended: Call) => {
		const s = state();
		if (call() !== ended) return;
		if (s.kind !== "live") return finish("dropped");
		const elapsed = (performance.now() - s.liveAt) / 1000;
		finish(elapsed >= ended.maxDurationSecs - LIMIT_SLACK_SECS ? "time_up" : "dropped");
	};

	// Your interim transcripts replace each other until the final one lands; consecutive text
	// from one side joins its current turn.
	const say = (who: Turn["who"], text: string, final: boolean) => {
		setTranscript((prev) => {
			// The other side can cut in between your interim and its final, which then starts a new turn.
			const turns =
				prev.at(-1)?.who === who ? prev : prev.map((turn) => ({ ...turn, interim: "" })).filter((turn) => turn.text);
			const last = turns.at(-1);
			const turn = last?.who === who ? last : { who, text: "", interim: "" };
			const next = final ? { who, text: `${turn.text} ${text}`.trim(), interim: "" } : { ...turn, interim: text };
			return last === turn ? [...turns.slice(0, -1), next] : [...turns, next];
		});
	};

	const onMessage = (current: Call, el: MoqWatch, segments: Set<unknown>, { label, type, data }: Message) => {
		if (call() !== current) return;
		if (label === "moq-transport") {
			if (type === "session-ending") hangup(current);
			return;
		}
		const text = data?.text;
		switch (type) {
			case "user-started-speaking":
				// Barge-in: drop the reply already buffered ahead instead of letting it drain.
				el.reset();
				break;
			case "user-transcription":
				if (typeof text === "string") say("you", text, data?.final === true);
				break;
			case "bot-output":
				// RTVI 2.x repeats a sentence as it is spoken, under one segment_id.
				if (typeof text === "string" && !segments.has(data?.segment_id)) {
					segments.add(data?.segment_id);
					say("ai", text, true);
				}
				break;
			case "error":
				// A provider fell over mid-call.
				if (data?.fatal === true) finish("dropped");
				break;
		}
	};

	// Watch the status broadcast over MoQ to show live worker availability without polling.
	const statusEffects = new Signals.Effect();
	onCleanup(() => statusEffects.close());

	const bindStatus = (el: MoqWatch) => {
		statusEffects.run((effect) => {
			setRelayConnected(effect.get(el.connection.status) === "connected");
		});
		statusEffects.run((effect) => {
			const active = effect.get(el.broadcast.out.active);
			if (!active) {
				setAgentStatus(undefined);
				return;
			}
			// A read can fail while the broadcast stays up, so subscribe again, backing off, until it goes.
			let consumer: Json.Snapshot.Consumer<unknown> | undefined;
			effect.cleanup(() => consumer?.close());
			effect.spawn(async () => {
				for (let backoff = STATUS_RETRY_MS; ; backoff = Math.min(backoff * 2, STATUS_RETRY_MAX_MS)) {
					consumer = new Json.Snapshot.Consumer<unknown>({ track: active.track("status") });
					try {
						for (;;) {
							const next = await consumer.latest();
							if (effect.abort.aborted) return;
							// A finished track: the worker is going away, and its broadcast with it.
							if (!next) return setAgentStatus(undefined);
							setAgentStatus(parseAgentStatus(next.value));
							backoff = STATUS_RETRY_MS;
						}
					} catch {
						if (effect.abort.aborted) return;
						setAgentStatus(undefined);
					} finally {
						consumer.close();
					}
					try {
						await Clock.sleep(Clock.Duration.millis(backoff), { signal: effect.abort });
					} catch {
						return; // The broadcast changed or the page went away.
					}
				}
			});
		});
	};

	// Each new publisher broadcast starts with our whole RTVI log, including queued messages.
	const bindPublish = (effects: Signals.Effect, el: MoqPublish, current: Call) => {
		effects.run((effect) => {
			const broadcast = effect.get(el.broadcast.out.active);
			if (!broadcast) return;
			const track = broadcast.createTrack(RTVI_TRACK, { compression: "deflate" });
			if (!track) throw new Error(`the track ${RTVI_TRACK} already exists`);
			const producer = new Json.Stream.Producer<Message>({ track });
			for (const record of current.messages) producer.append(record, Net.Time.Timestamp.unscaled(0n));
			current.producer = producer;
			effect.cleanup(() => {
				if (current.producer === producer) current.producer = undefined;
				producer.finish();
			});
		});
	};

	const bindWatch = (effects: Signals.Effect, el: MoqWatch, current: Call) => {
		const seen = { epoch: undefined as string | undefined, seq: -1 };
		// Kept across reconnects of this call's player, which restate the window.
		const timeline = new Timeline();
		const segments = new Set<unknown>();
		effects.run((effect) => {
			const root = effect.get(el.audio.out.root);
			if (!root) return;
			setVoice(root);
			effect.cleanup(() => setVoice((v) => (v === root ? undefined : v)));
		});
		effects.run((effect) => {
			current.log.playhead(effect.get(el.audio.out.timestamp)?.asMillis());
		});
		// The decoder reports a frame only once playback nears it, so a reply streamed ahead shows up
		// here first: the frames are already in the buffer.
		effects.run((effect) => {
			current.log.buffer(
				effect.get(el.audio.out.buffered).map(({ start, end }) => ({ start: start.asMillis(), end: end.asMillis() })),
			);
		});
		// The ring stalls before the first reply, when one runs dry, and on a barge-in's reset.
		effects.run((effect) => {
			current.log.replying(!effect.get(el.audio.out.stalled), MediaClock.now().asMillis());
		});
		effects.run((effect) => {
			const stats = effect.get(el.audio.out.stats);
			if (stats) current.log.audioStats(stats);
		});
		effects.run((effect) => {
			const active = effect.get(el.broadcast.out.active);
			if (!active) {
				// The agent's broadcast went away mid-call, such as a crashed worker that never said
				// `session-ending`. Coming back reruns this effect, which cancels the hangup.
				const s = state();
				if (s.kind === "live" && s.call === current) {
					const timer = setTimeout(() => hangup(current), RECONNECT_GRACE_MS);
					effect.cleanup(() => clearTimeout(timer));
				}
				return;
			}
			onPickup(current);

			const timelineTrack = active.track(TIMELINE_TRACK).subscribe();
			effect.cleanup(() => timelineTrack.close());
			const records = new Json.Window.Consumer<AgentRecord>({ track: timelineTrack });
			effect.spawn(async () => {
				for await (const { value } of records) {
					if (!("push" in value) || !timeline.accept(value.push.index, value.push.value)) continue;
					current.log.agent(value.push.value);
				}
			});

			const track = active.track(RTVI_TRACK).subscribe();
			effect.cleanup(() => track.close());
			const consumer = new Json.Stream.Consumer<Message>({ track });
			effect.spawn(async () => {
				for await (const {
					value: { seq, epoch, ...message },
				} of consumer) {
					if (typeof seq === "number") {
						if (epoch !== seen.epoch) Object.assign(seen, { epoch, seq: -1 });
						if (seq <= seen.seq) continue;
						seen.seq = seq;
					}
					onMessage(current, el, segments, message);
				}
			});
		});
	};

	const status = () => {
		switch (state().kind) {
			case "checking":
				return "Asking for your microphone...";
			case "challenge":
				return "Checking you're not a bot...";
			case "minting":
				return "Getting a line...";
			case "dialing":
				return "Waiting for the agent to pick up...";
			case "live":
				return "Live. Talk normally, and interrupt whenever.";
			case "idle":
				return undefined;
		}
	};

	const outcome = () => {
		const s = state();
		return s.kind === "idle" ? s.outcome : undefined;
	};

	const idleHint = () => {
		if (!RELAY_URL || !SITE_KEY) return UNCONFIGURED;
		const agent = agentStatus();
		if (!agent) {
			return relayConnected() ? OUTCOMES.offline : "Connecting to relay...";
		}
		if (agent.budget_exhausted) return OUTCOMES.daily_budget;
		if (agent.busy) return `Every line is busy (${agent.active}/${agent.max}). Try again in a few minutes.`;
		const secs = agent.max_duration_secs;
		const limit = secs < 60 ? `${secs} seconds` : `${Math.round(secs / 60)} minute${secs < 90 ? "" : "s"}`;
		return `${limit}, English, self-hosted preview (${agent.active}/${agent.max} active). Needs your microphone.`;
	};

	return (
		<div class="not-prose my-8 rounded-2xl border border-slate-700 bg-slate-950 p-5 shadow-xl sm:p-6">
			<Cat voice={voice()} class="mx-auto mb-5 block h-40 w-40" />
			<div class="flex flex-wrap items-center gap-3">
				<Show
					when={state().kind !== "idle"}
					fallback={
						<button
							type="button"
							onClick={start}
							disabled={!SITE_KEY || unavailable(agentStatus()) !== undefined}
							class="rounded-lg bg-green-500 px-5 py-3 font-bold text-slate-950 transition hover:bg-green-400 disabled:cursor-not-allowed disabled:opacity-50"
						>
							Start talking
						</button>
					}
				>
					<button
						type="button"
						onClick={stop}
						class="rounded-lg border border-slate-600 px-5 py-3 font-semibold text-slate-200 transition hover:border-slate-400 hover:text-white"
					>
						Stop
					</button>
				</Show>
				<p class="m-0 text-sm text-slate-400" role="status" aria-live="polite">
					<Show
						when={status()}
						fallback={
							<Show when={outcome()} fallback={idleHint()}>
								{(why) => (
									<span class={why() === "time_up" ? "text-slate-300" : "text-amber-300"}>{OUTCOMES[why()]}</span>
								)}
							</Show>
						}
					>
						{status()}
					</Show>
				</p>
				<Show when={remaining() !== undefined}>
					<span class="ml-auto font-mono text-xs text-slate-500" role="timer" aria-label="Time left">
						{clock(remaining() ?? 0)}
					</span>
				</Show>
			</div>

			<p class="mt-3 mb-0 text-xs text-slate-500">
				Your microphone goes to Deepgram, and the conversation to OpenAI and Cartesia. Don't share private information.
			</p>

			<div ref={turnstileContainer} classList={{ "mt-4": state().kind === "challenge" }} />

			<Transcript turns={transcript()} log={log()} live={call() !== undefined} />

			{/* Hidden status watcher so availability updates live over MoQ without polling. */}
			<Show when={RELAY_URL}>
				{(url) => (
					<moq-watch
						ref={bindStatus}
						class="hidden"
						prop:url={url()}
						prop:name={Net.Path.from(Voice.STATUS)}
						prop:muted={true}
					/>
				)}
			</Show>

			<Show when={call()} keyed>
				{(current) => {
					const effects = new Signals.Effect();
					onCleanup(() => effects.close());
					return (
						<>
							<moq-publish
								ref={(el: MoqPublish) => bindPublish(effects, el, current)}
								class="hidden"
								prop:url={current.url}
								prop:name={Net.Path.from(Voice.caller(current.ticket.id))}
								prop:source="camera"
								prop:visible="never"
								// Without this, an idle camera source still opens the camera.
								prop:idle="release"
							/>
							<moq-watch
								ref={(el: MoqWatch) => bindWatch(effects, el, current)}
								class="hidden"
								prop:url={current.url}
								prop:name={Net.Path.from(Voice.agent(current.ticket.id))}
								prop:volume={1}
								prop:delay={Clock.Duration.millis(100)}
								// The agent sends its reply up to ~25s ahead of real time; holding less drops it.
								prop:lookahead={Clock.Duration.secs(30)}
							/>
						</>
					);
				}}
			</Show>
		</div>
	);
}
