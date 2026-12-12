// Section 7: three tracks whose groups never line up, on one media timeline. Drag the `Time` anchor and every track
// resolves it to its own group; switch renditions and the picture changes at exactly that moment.
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { opaque } from "./rack";
import { abr, type Group, resolve, seconds, stamp, TRACKS, type Track } from "./stamp";
import { Button, COLOR, Figure, MONO, Slider, Swatch } from "./ui";

const W = 600;
const LEFT = 116;
const RIGHT = 590;
const FROM = 240; // media seconds at the left edge
const SPAN = 12;
const PXS = (RIGHT - LEFT) / SPAN;
const AXIS_Y = 16;
const ROW_Y = 30;
const ROW_H = 26;
const ROW_GAP = 10;
const PLAYER_Y = ROW_Y + TRACKS.length * (ROW_H + ROW_GAP) + 14;
const H = PLAYER_Y + ROW_H + 8;

const [P480, P1080] = TRACKS;
const x = (s: number) => LEFT + (s - FROM) * PXS;
const LABEL = 40; // the narrowest player interval that fits a rendition label
const MAX = FROM + SPAN - 0.1; // the last tenth of a second the timeline draws
const clamp = (s: number) => Math.min(MAX, Math.max(FROM, s));
const khz = (t: Track) => (t.timescale >= 1_000_000 ? `${t.timescale / 1_000_000} MHz` : `${t.timescale / 1000} kHz`);
const digits = (n: number) => n.toLocaleString("en-US").replaceAll(",", " ");

export default function TimestampsDiagram() {
	const [at, setAt] = createSignal(244.5);
	const [switched, setSwitched] = createSignal(true);
	const [e2ee, setE2ee] = createSignal(false);
	const [news, setNews] = createSignal("");
	const id = createUniqueId();
	// The anchor's label, kept inside the figure while its line sits at the edge.
	const pill = () => Math.min(Math.max(x(at()), 30), W - 30);

	const name = (t: Track) => (e2ee() ? opaque(t.name) : t.name);
	const groups = (t: Track) => {
		const out: Group[] = [];
		for (let g = resolve(t, stamp(t, FROM)); seconds(t, g.start) < FROM + SPAN; g = resolve(t, g.end)) out.push(g);
		return out;
	};
	const resolved = createMemo(() => TRACKS.map((t) => resolve(t, stamp(t, at()))));
	const sw = createMemo(() => abr(P480, P1080, at()));

	const describe = () => {
		const where = TRACKS.map((t, i) => `${name(t)} group ${resolved()[i].sequence}`).join(", ");
		const change = switched()
			? ` The player switches from 480p to 1080p at ${at().toFixed(1)} s, decoding ${sw().decodeOnly.toFixed(1)} s of 1080p it never shows.`
			: "";
		setNews(`Time(${at().toFixed(1)} s) resolves to ${where}.${change}`);
	};

	// Dragging anywhere on the timeline moves the anchor; the slider is the keyboard path to the same thing.
	let svg!: SVGSVGElement;
	const drag = (e: PointerEvent) => {
		const box = svg.getBoundingClientRect();
		const vx = ((e.clientX - box.left) / box.width) * W;
		setAt(clamp(Math.round((FROM + (vx - LEFT) / PXS) * 10) / 10));
	};

	const label =
		"A shared media timeline from 240 to 252 seconds with three tracks: 480p video in 2-second groups, 1080p video in 3-second groups, and audio in 1-second groups, each with its own timescale. A Time anchor at one moment resolves to a different group number on each track. Switching from 480p to 1080p at that moment starts 1080p at the keyframe of the group containing it and presents from exactly that moment. With end-to-end encryption on, names and payloads are opaque, but timestamps still resolve.";

	return (
		<Figure
			label={label}
			controls={
				<>
					<Slider
						label="Time(t)"
						min={FROM}
						max={MAX}
						step={0.1}
						value={at()}
						text={`${at().toFixed(1)} s`}
						onInput={(v) => {
							setAt(v);
							describe();
						}}
					/>
					<Button
						pressed={switched()}
						onClick={() => {
							setSwitched(!switched());
							describe();
						}}
					>
						ABR switch 480p → 1080p at t
					</Button>
					<Button
						pressed={e2ee()}
						onClick={() => {
							setE2ee(!e2ee());
							setNews(
								e2ee()
									? "moq-e2ee on: the relay sees opaque names and ciphertext, but frame timestamps are transport fields, so Time anchors still resolve."
									: "moq-e2ee off: the relay sees track names and plaintext payloads.",
							);
						}}
					>
						moq-e2ee (project draft)
					</Button>
					<span class="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
						<Swatch color={COLOR.green}>resolved group</Swatch>
						<Swatch color={COLOR.violet} hatch>
							decoded, not shown
						</Swatch>
					</span>
					<p class="min-h-5 w-full text-xs text-ink-3" aria-live="polite">
						{news()}
					</p>
				</>
			}
		>
			<svg
				ref={svg}
				viewBox={`0 0 ${W} ${H}`}
				class="block w-full cursor-ew-resize touch-pan-y"
				aria-hidden="true"
				onPointerDown={(e) => {
					svg.setPointerCapture(e.pointerId);
					// A touch may turn out to be a vertical scroll, which the browser takes over with `pointercancel`, so it
					// moves the anchor only once it moves sideways or lifts.
					if (e.pointerType !== "touch") drag(e);
				}}
				onPointerMove={(e) => {
					if (svg.hasPointerCapture(e.pointerId)) drag(e);
				}}
				onPointerUp={(e) => {
					// A press that started elsewhere, such as a text selection, doesn't move the anchor.
					if (!svg.hasPointerCapture(e.pointerId)) return;
					drag(e);
					describe();
				}}
				onPointerCancel={() => describe()}
			>
				<defs>
					<pattern id={`${id}-cipher`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
						<rect width="4" height="4" fill="rgba(148, 163, 184, 0.12)" />
						<rect width="1.2" height="4" fill={COLOR.dim} />
					</pattern>
					<pattern id={`${id}-decode`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
						<rect width="5" height="5" fill="rgba(167, 139, 250, 0.15)" />
						<rect width="1.5" height="5" fill={COLOR.violet} />
					</pattern>
					<clipPath id={`${id}-clip`}>
						<rect x={LEFT} y={0} width={RIGHT - LEFT} height={H} />
					</clipPath>
				</defs>

				<For each={Array.from({ length: SPAN + 1 }, (_, i) => FROM + i)}>
					{(s) => (
						<g>
							<line x1={x(s)} x2={x(s)} y1={AXIS_Y + 4} y2={PLAYER_Y + ROW_H} stroke={COLOR.line} stroke-width="0.5" />
							<Show when={s % 2 === 0}>
								<text x={x(s)} y={AXIS_Y} text-anchor="middle" fill={COLOR.dim} font-size="9.5" font-family={MONO}>
									{s} s
								</text>
							</Show>
						</g>
					)}
				</For>

				<For each={TRACKS}>
					{(t, i) => {
						const y = ROW_Y + i() * (ROW_H + ROW_GAP);
						return (
							<g>
								<text
									x={0}
									y={y + 11}
									fill={COLOR.text}
									font-size="11.5"
									font-weight="600"
									font-family={e2ee() ? MONO : undefined}
								>
									{name(t)}
								</text>
								<text x={0} y={y + 23} fill={COLOR.neutral} font-size="9.5" font-family={MONO}>
									{t.group} s groups · {khz(t)}
								</text>
								<g clip-path={`url(#${id}-clip)`}>
									<For each={groups(t)}>
										{(g) => {
											const hit = () => resolved()[i()].sequence === g.sequence;
											const x0 = x(seconds(t, g.start));
											const x1 = x(seconds(t, g.end));
											return (
												<g>
													<rect
														x={x0 + 1}
														y={y}
														width={x1 - x0 - 2}
														height={ROW_H}
														rx="4"
														fill={e2ee() ? `url(#${id}-cipher)` : hit() ? "rgba(34, 197, 94, 0.18)" : COLOR.track}
														stroke={hit() ? COLOR.green : COLOR.line}
														stroke-width={hit() ? 2 : 1}
													/>
													{/* Every group opens with a keyframe. */}
													<rect
														x={x0 + 1}
														y={y}
														width="4"
														height={ROW_H}
														rx="1.5"
														fill={t.kind === "audio" ? COLOR.sky : COLOR.green}
													/>
													<text
														x={Math.max(x0, LEFT) + 9}
														y={y + 17}
														fill={hit() ? COLOR.text : COLOR.neutral}
														font-size="10.5"
														font-family={MONO}
													>
														#{g.sequence}
													</text>
												</g>
											);
										}}
									</For>
								</g>
							</g>
						);
					}}
				</For>

				<text x={0} y={PLAYER_Y + 11} fill={COLOR.text} font-size="11.5" font-weight="600">
					player
				</text>
				<text x={0} y={PLAYER_Y + 23} fill={COLOR.neutral} font-size="9.5" font-family={MONO}>
					{switched() ? "480p, then 1080p" : "480p"}
				</text>
				<rect
					x={LEFT + 1}
					y={PLAYER_Y}
					width={Math.max(0, (switched() ? x(at()) : RIGHT) - LEFT - 1)}
					height={ROW_H}
					rx="4"
					fill="rgba(56, 189, 248, 0.25)"
					stroke={COLOR.sky}
				/>
				<Show when={switched()}>
					<rect
						x={x(seconds(P1080, sw().to.start))}
						y={PLAYER_Y + ROW_H / 2}
						width={x(at()) - x(seconds(P1080, sw().to.start))}
						height={ROW_H / 2}
						fill={`url(#${id}-decode)`}
					/>
					<rect
						x={x(at())}
						y={PLAYER_Y}
						width={RIGHT - x(at())}
						height={ROW_H}
						rx="4"
						fill="rgba(34, 197, 94, 0.25)"
						stroke={COLOR.green}
					/>
					<Show when={RIGHT - x(at()) >= LABEL}>
						<text x={x(at()) + 6} y={PLAYER_Y + 17} fill={COLOR.text} font-size="10.5" font-family={MONO}>
							1080p
						</text>
					</Show>
				</Show>
				<Show when={!switched() || x(at()) - LEFT >= LABEL}>
					<text x={LEFT + 6} y={PLAYER_Y + 17} fill={COLOR.text} font-size="10.5" font-family={MONO}>
						480p
					</text>
				</Show>

				{/* The anchor, on top of everything. */}
				<line
					x1={x(at())}
					x2={x(at())}
					y1={AXIS_Y + 6}
					y2={PLAYER_Y + ROW_H + 4}
					stroke={COLOR.green}
					stroke-width="2"
				/>
				<rect x={pill() - 30} y={AXIS_Y - 12} width="60" height="16" rx="8" fill={COLOR.green} />
				<text
					x={pill()}
					y={AXIS_Y}
					text-anchor="middle"
					fill="#052e16"
					font-size="10"
					font-weight="700"
					font-family={MONO}
				>
					{at().toFixed(1)} s
				</text>
			</svg>

			<ul class="mt-3 flex flex-col gap-1 font-mono text-xs text-ink-3">
				<For each={TRACKS}>
					{(t, i) => (
						<li>
							<span class="text-ink-2">SUBSCRIBE</span> {name(t)} Start=
							<span class="text-accent-ink">Time({digits(stamp(t, at()))})</span> → group{" "}
							<span class="text-ink">#{resolved()[i()].sequence}</span>
						</li>
					)}
				</For>
				<li class="pt-1 font-sans">
					By group number instead, 1080p group #{resolved()[0].sequence} (480p's number) starts at{" "}
					{resolved()[0].sequence * P1080.group} s, {Math.round(resolved()[0].sequence * P1080.group - at())} s away.
				</li>
			</ul>
		</Figure>
	);
}
