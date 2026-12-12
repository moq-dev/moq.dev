// Talk to the self-hosted Pipecat voice agent over MoQ (moq-dev/moq demo/voice).
// <moq-publish> sends the mic at `viewer/voice/<id>.hang`, <moq-watch> plays the reply
// from `voice/<id>.hang`, a hidden <moq-watch> follows `voice/status` for live capacity,
// and RTVI rides a `transcript.json.z` side track in each direction.
import * as Json from "@moq/json";
import { Clock, Net, assets as publishAssets, Signals } from "@moq/publish";
import "@moq/publish/element";
import type MoqPublish from "@moq/publish/element";
import { assets as watchAssets } from "@moq/watch";
import "@moq/watch/element";
import type MoqWatch from "@moq/watch/element";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { type AgentRecord, CallLog } from "./voice/call";
import Cat from "./voice/cat";
import Transcript, { type Turn } from "./voice/transcript";

// Load the worklets the build emits to /assets/ rather than blob: URLs.
publishAssets("/assets/");
watchAssets("/assets/");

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

// Snapshot published on `voice/status` (moq-dev/moq demo/voice).
type AgentStatus = {
	active: number;
	max: number;
	busy: boolean;
	budget_exhausted: boolean;
	max_duration_secs: number;
};

const RELAY_URL = new URL("/demo", import.meta.env.PUBLIC_RELAY_URL);
const STATUS_BROADCAST = Net.Path.from("voice/status");

// The agent subscribes to this fixed-name track on our broadcast and publishes its own beside
// its audio. Neither is in the catalog.
const RTVI_TRACK = "transcript.json.z";
// The agent's own measurements of the call (moq-dev/moq demo/voice/README.md), a window of records.
const TIMELINE_TRACK = "voice.json";
const RTVI_VERSION = "2.1.0";

const DEFAULT_MAX_DURATION_SECS = 300;
// How long to wait for the worker to announce `voice/<id>.hang` after we start publishing.
const PICKUP_TIMEOUT_MS = 20_000;
// A hangup this close to the limit is the limit: the agent stops at its own start time, which
// lands slightly before our pickup.
const LIMIT_SLACK_SECS = 15;
// How long a live call waits for the agent's broadcast to come back before calling it dropped:
// long enough to ride out a relay reconnect, short of leaving a dead call looking live.
const RECONNECT_GRACE_MS = 5_000;

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

function randomSessionId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	let out = "";
	for (const byte of bytes) out += ID_ALPHABET[byte % ID_ALPHABET.length];
	return out;
}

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

type Outcome =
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

type Phase = "idle" | "checking" | "connecting" | "live";

// Everything one call holds, so teardown is one place.
type Call = {
	gen: number;
	id: string;
	requestBroadcast: string;
	responseBroadcast: string;
	maxDurationSecs: number;
	timers: ReturnType<typeof setTimeout>[];
	ticker?: ReturnType<typeof setInterval>;
	liveAt?: number;
	epoch: string;
	messages: Message[];
	producer?: Json.Stream.Producer<Message>;
	log: CallLog;
};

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

function clock(secs: number): string {
	return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}

export default function VoiceDemo() {
	const [phase, setPhase] = createSignal<Phase>("idle");
	const [outcome, setOutcome] = createSignal<Outcome>();
	const [agentStatus, setAgentStatus] = createSignal<AgentStatus>();
	const [relayConnected, setRelayConnected] = createSignal(false);
	// Mounts the publisher and player for an active call.
	const [mounted, setMounted] = createSignal<Call>();
	const [remaining, setRemaining] = createSignal<number>();
	const [transcript, setTranscript] = createSignal<Turn[]>([]);
	// The agent's decoded audio, before volume, for the cat to lip-sync to.
	const [voice, setVoice] = createSignal<AudioNode>();
	// The last call's measurements, kept after it ends so the reader can look them over.
	const [log, setLog] = createSignal<CallLog>();

	// Bumped by every start and teardown, so an await that resumes after Stop sees it is stale
	// and backs out instead of resurrecting the call.
	let generation = 0;
	let current: Call | undefined;

	const send = (call: Call, message: Message) => {
		const record = { ...message, seq: call.messages.length, epoch: call.epoch };
		call.messages.push(record);
		call.producer?.append({ value: record });
	};

	// Tear the call down and show why. `undefined` is the reader's own Stop.
	const finish = (gen: number, why: Outcome | undefined) => {
		if (gen !== generation) return;
		generation += 1;
		const call = current;
		current = undefined;
		if (call) {
			for (const timer of call.timers) clearTimeout(timer);
			clearInterval(call.ticker);
			// The agent hangs up at once on this, instead of waiting for us to redial. Unmounting
			// right after is safe: the cleanly finished track still goes out, since closing the
			// connection drains it rather than cutting it off.
			send(call, { label: "moq-transport", type: "session-ending" });
			setMounted(undefined);
		}
		setRemaining(undefined);
		setOutcome(why);
		setPhase("idle");
	};

	const stop = () => finish(generation, undefined);
	onCleanup(stop);

	// Surface worker offline/budget refusal immediately if it happens while waiting for pickup.
	createEffect(() => {
		const state = agentStatus();
		const call = current;
		if (phase() !== "connecting" || !call || call.liveAt !== undefined) return;
		if (!state && relayConnected()) return finish(call.gen, "offline");
		if (state?.budget_exhausted) return finish(call.gen, "daily_budget");
	});

	const start = async () => {
		if (phase() !== "idle") return;
		const gen = ++generation;
		setOutcome(undefined);
		setTranscript([]);
		setPhase("checking");

		const state = agentStatus();
		if (!state) return finish(gen, "offline");
		if (state.budget_exhausted) return finish(gen, "daily_budget");
		if (state.busy) return finish(gen, "busy");

		if (!supported()) return finish(gen, "unsupported");
		const mic = await probeMicrophone();
		if (gen !== generation) return;
		if (mic) return finish(gen, mic);

		const latest = agentStatus();
		if (!latest) return finish(gen, "offline");
		if (latest.budget_exhausted) return finish(gen, "daily_budget");
		if (latest.busy) return finish(gen, "busy");

		const id = randomSessionId();
		const epoch = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join(
			"",
		);
		const call: Call = {
			gen,
			id,
			requestBroadcast: `viewer/voice/${id}.hang`,
			responseBroadcast: `voice/${id}.hang`,
			maxDurationSecs: latest.max_duration_secs || DEFAULT_MAX_DURATION_SECS,
			timers: [],
			epoch,
			messages: [],
			log: new CallLog(),
		};
		setLog(call.log);
		current = call;
		// Queued until the publisher's broadcast exists, so the agent reads it first.
		send(call, {
			label: "rtvi-ai",
			type: "client-ready",
			id: crypto.randomUUID(),
			data: { version: RTVI_VERSION, about: { library: "moq.dev" } },
		});

		setPhase("connecting");
		setMounted(call);
		call.timers.push(
			setTimeout(() => {
				const st = agentStatus();
				if (!st) return finish(gen, "offline");
				if (st.budget_exhausted) return finish(gen, "daily_budget");
				if (st.busy) return finish(gen, "busy");
				finish(gen, "no_pickup");
			}, PICKUP_TIMEOUT_MS),
		);
	};

	// The agent's broadcast appearing is the pickup we can hear.
	const onPickup = (call: Call) => {
		if (call.gen !== generation || call.liveAt !== undefined) return;
		const max = call.maxDurationSecs;
		for (const timer of call.timers) clearTimeout(timer);
		call.timers = [setTimeout(() => finish(call.gen, "time_up"), max * 1000)];
		const liveAt = performance.now();
		call.liveAt = liveAt;
		setRemaining(max);
		call.ticker = setInterval(() => {
			setRemaining(Math.max(0, Math.ceil(max - (performance.now() - liveAt) / 1000)));
		}, 1000);
		setPhase("live");
	};

	const hangup = (call: Call) => {
		if (call.liveAt === undefined) return finish(call.gen, "dropped");
		const elapsed = (performance.now() - call.liveAt) / 1000;
		finish(call.gen, elapsed >= call.maxDurationSecs - LIMIT_SLACK_SECS ? "time_up" : "dropped");
	};

	// Your interim transcripts replace each other until the final one lands; consecutive text
	// from one side joins its current turn.
	const say = (who: Turn["who"], text: string, final: boolean) => {
		setTranscript((turns) => {
			const last = turns.at(-1);
			const turn = last?.who === who ? last : { who, text: "", interim: "" };
			const next = final ? { who, text: `${turn.text} ${text}`.trim(), interim: "" } : { ...turn, interim: text };
			return last === turn ? [...turns.slice(0, -1), next] : [...turns, next];
		});
	};

	const onMessage = (call: Call, el: MoqWatch, segments: Set<unknown>, { label, type, data }: Message) => {
		if (call.gen !== generation) return;
		if (label === "moq-transport") {
			if (type === "session-ending") hangup(call);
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
				if (data?.fatal === true) finish(call.gen, "dropped");
				break;
		}
	};

	// Watch `voice/status` over MoQ to show live worker availability without polling.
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
			const track = active.track("status").subscribe();
			effect.cleanup(() => track.close());
			const consumer = new Json.Snapshot.Consumer<unknown>({ track });
			effect.spawn(async () => {
				for (;;) {
					let next: Awaited<ReturnType<typeof consumer.latest>>;
					try {
						next = await consumer.latest();
					} catch {
						setAgentStatus(undefined);
						break;
					}
					if (!next) {
						setAgentStatus(undefined);
						break;
					}
					setAgentStatus(parseAgentStatus(next.value));
				}
			});
		});
	};

	// Our side of RTVI. The broadcast is rebuilt on every reconnect, so each one replays the log.
	const bindPublish = (effects: Signals.Effect, el: MoqPublish, call: Call) => {
		effects.run((effect) => {
			const broadcast = effect.get(el.broadcast.net);
			if (!broadcast) return;
			const producer = new Json.Stream.Producer<Message>({
				track: broadcast.createTrack(RTVI_TRACK, { compress: true }),
			});
			for (const record of call.messages) producer.append({ value: record });
			call.producer = producer;
			effect.cleanup(() => {
				if (call.producer === producer) call.producer = undefined;
				producer.finish();
			});
		});
	};

	const bindWatch = (effects: Signals.Effect, el: MoqWatch, call: Call) => {
		const seen = { epoch: undefined as string | undefined, seq: -1 };
		const segments = new Set<unknown>();
		effects.run((effect) => {
			const root = effect.get(el.audio.out.root);
			if (!root) return;
			setVoice(root);
			effect.cleanup(() => setVoice((v) => (v === root ? undefined : v)));
		});
		effects.run((effect) => {
			call.log.playhead(effect.get(el.audio.out.timestamp));
		});
		// The decoder reports a frame only once playback nears it, so a reply streamed ahead shows up
		// here first: the frames are already in the buffer.
		effects.run((effect) => {
			call.log.buffer(effect.get(el.audio.out.buffered));
		});
		// The ring stalls before the first reply, when one runs dry, and on a barge-in's reset.
		effects.run((effect) => {
			call.log.replying(!effect.get(el.audio.out.stalled), performance.now());
		});
		effects.spawn(async () => {
			const arrivals = el.audio.arrivals();
			effects.cleanup(() => arrivals.close());
			for (;;) {
				const next = await arrivals.next();
				if (!next) return;
				if (next.kind === "frame") call.log.received(next.timestamp, next.arrival, next.late);
				else call.log.gap(next.timestamp, next.duration, performance.now());
			}
		});
		effects.run((effect) => {
			const active = effect.get(el.broadcast.out.active);
			if (!active) {
				// The agent's broadcast went away mid-call, such as a crashed worker that never said
				// `session-ending`. Coming back reruns this effect, which cancels the hangup.
				if (call.liveAt !== undefined) {
					const timer = setTimeout(() => hangup(call), RECONNECT_GRACE_MS);
					effect.cleanup(() => clearTimeout(timer));
				}
				return;
			}
			onPickup(call);

			const timeline = active.track(TIMELINE_TRACK).subscribe();
			effect.cleanup(() => timeline.close());
			const records = new Json.Window.Consumer<AgentRecord>({ track: timeline });
			effect.spawn(async () => {
				for await (const { value } of records) {
					if ("push" in value) call.log.agent(value.push.value);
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
					onMessage(call, el, segments, message);
				}
			});
		});
	};

	const status = () => {
		switch (phase()) {
			case "checking":
				return "Asking for your microphone...";
			case "connecting":
				return "Waiting for the agent to pick up...";
			case "live":
				return "Live. Talk normally, and interrupt whenever.";
			default:
				return undefined;
		}
	};

	const idleHint = () => {
		const state = agentStatus();
		if (!state) {
			return relayConnected() ? OUTCOMES.offline : "Connecting to relay...";
		}
		if (state.budget_exhausted) return OUTCOMES.daily_budget;
		if (state.busy) return `Every line is busy (${state.active}/${state.max}). Try again in a few minutes.`;
		const mins = Math.round(state.max_duration_secs / 60);
		return `${mins} minutes, English, self-hosted preview (${state.active}/${state.max} active). Needs your microphone.`;
	};

	const canStart = () => {
		const state = agentStatus();
		return state !== undefined && !state.busy && !state.budget_exhausted;
	};

	return (
		<div class="not-prose my-8 rounded-2xl border border-slate-700 bg-slate-950 p-5 shadow-xl sm:p-6">
			<Cat voice={voice()} class="mx-auto mb-5 block h-40 w-40" />
			<div class="flex flex-wrap items-center gap-3">
				<Show
					when={phase() !== "idle"}
					fallback={
						<button
							type="button"
							onClick={start}
							disabled={!canStart()}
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
				<Show when={phase() === "live" && remaining() !== undefined}>
					<span class="ml-auto font-mono text-xs text-slate-500" role="timer" aria-label="Time left">
						{clock(remaining() ?? 0)}
					</span>
				</Show>
			</div>

			<Transcript turns={transcript()} log={log()} live={mounted() !== undefined} />

			{/* Hidden status watcher so availability updates live over MoQ without polling. */}
			<moq-watch ref={bindStatus} class="hidden" prop:url={RELAY_URL} prop:name={STATUS_BROADCAST} prop:muted={true} />

			<Show when={mounted()} keyed>
				{(call) => {
					const effects = new Signals.Effect();
					onCleanup(() => effects.close());
					return (
						<>
							<moq-publish
								ref={(el: MoqPublish) => bindPublish(effects, el, call)}
								class="hidden"
								prop:url={RELAY_URL}
								prop:name={Net.Path.from(call.requestBroadcast)}
								prop:source="camera"
								prop:invisible={true}
								// Without this, an invisible camera source still opens the camera.
								prop:capture="release"
							/>
							<moq-watch
								ref={(el: MoqWatch) => bindWatch(effects, el, call)}
								class="hidden"
								prop:url={RELAY_URL}
								prop:name={Net.Path.from(call.responseBroadcast)}
								prop:volume={1}
								prop:delay={Clock.Milli(100)}
								// The agent sends its reply up to ~25s ahead of real time; holding less drops it.
								prop:buffer={Clock.Milli(30_000)}
							/>
						</>
					);
				}}
			</Show>

			<p class="mt-4 mb-0 text-xs text-slate-500">
				Calls run over the public demo relay and send audio to Deepgram, OpenAI, and Cartesia for the session. Don't
				share private information.
			</p>
		</div>
	);
}
