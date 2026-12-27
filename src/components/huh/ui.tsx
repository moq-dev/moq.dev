import { For, type JSX, Show } from "solid-js";

// The palette every /huh diagram draws with. Amber and red are kept for waiting and loss.
export const COLOR = {
	green: "#22c55e",
	sky: "#38bdf8",
	violet: "#a78bfa",
	amber: "#f59e0b",
	red: "#ef4444",
	track: "#0b1222",
	line: "#334155",
	text: "#f1f5f9",
	dim: "#64748b",
	neutral: "#94a3b8",
};

export const MONO = "'JetBrains Mono', monospace";

// The card every diagram sits in: an accessible description, the drawing, then its controls.
export function Figure(props: { label: string; children: JSX.Element; controls?: JSX.Element; news?: string }) {
	return (
		<figure class="not-prose card relative -mx-5 select-none rounded-none border-x-0 px-3 py-4 sm:mx-0 sm:rounded-2xl sm:border-x sm:p-6">
			<figcaption class="sr-only">{props.label}</figcaption>
			{/* The caption describes the diagram without its initial animation state or controls. */}
			<div data-md-ignore>
				{props.children}
				<Show when={"controls" in props}>
					<div class="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm text-ink-2">{props.controls}</div>
				</Show>
			</div>
			<Show when={"news" in props}>
				<p class="mt-3 min-h-5 text-[0.82rem] text-ink-3" aria-live="polite">
					{props.news}
				</p>
			</Show>
		</figure>
	);
}

export function Button(props: {
	onClick: () => void;
	children: JSX.Element;
	pressed?: boolean;
	disabled?: boolean;
	primary?: boolean; // the one thing to press first
	label?: string;
	class?: string;
}) {
	const look = () => {
		if (props.primary) return "border-transparent bg-accent text-on-accent hover:bg-[#3bca71]";
		if (props.pressed) return "border-accent bg-accent-soft text-accent-ink";
		return "border-line-strong bg-surface-2 text-ink hover:border-ink-3";
	};
	return (
		<button
			type="button"
			class={`inline-flex min-h-9 items-center gap-2 rounded-lg border px-3.5 py-1.5 font-medium transition-colors aria-disabled:cursor-default aria-disabled:opacity-30 ${look()} ${props.class ?? ""}`}
			aria-pressed={props.pressed}
			aria-label={props.label}
			// aria-disabled rather than disabled, so focus stays put when a repeated press reaches a limit.
			aria-disabled={props.disabled}
			onClick={() => props.disabled || props.onClick()}
		>
			{props.children}
		</button>
	);
}

// Picks one of a few options, as a connected row of buttons.
export function Choice<T extends string>(props: {
	label: string;
	options: readonly { value: T; name: string }[];
	value: T;
	onChange: (value: T) => void;
}) {
	return (
		<fieldset class="flex flex-wrap items-center gap-2">
			<legend class="sr-only">{props.label}</legend>
			<span class="label" aria-hidden="true">
				{props.label}
			</span>
			<span class="flex flex-wrap gap-1 rounded-lg border border-line-strong bg-bg p-1">
				<For each={props.options}>
					{(o) => (
						<button
							type="button"
							class="rounded-md px-2.5 py-1 font-medium text-ink-3 transition-colors hover:text-ink aria-pressed:bg-surface-2 aria-pressed:text-ink"
							aria-pressed={props.value === o.value}
							onClick={() => props.onChange(o.value)}
						>
							{o.name}
						</button>
					)}
				</For>
			</span>
		</fieldset>
	);
}

// A labeled range input; the native control brings keyboard and screen reader support.
export function Slider(props: {
	label: string;
	min: number;
	max: number;
	step: number;
	value: number;
	text: string; // the value, as read aloud and shown
	onInput: (value: number) => void;
	class?: string;
}) {
	return (
		<label class={`flex items-center gap-3 ${props.class ?? ""}`}>
			<span class="label">{props.label}</span>
			<input
				type="range"
				class="min-w-0 flex-1 accent-green-500"
				min={props.min}
				max={props.max}
				step={props.step}
				value={props.value}
				aria-valuetext={props.text}
				onInput={(e) => props.onInput(e.currentTarget.valueAsNumber)}
			/>
			<span class="w-20 shrink-0 font-mono text-xs text-ink">{props.text}</span>
		</label>
	);
}

export function Swatch(props: { color: string; children: JSX.Element; hatch?: boolean }) {
	return (
		<span class="inline-flex items-center gap-1.5 text-xs text-ink-3">
			<span
				class="inline-block size-2.5 rounded-sm"
				style={{
					background: props.hatch
						? `repeating-linear-gradient(45deg, ${props.color} 0 2px, transparent 2px 4px)`
						: props.color,
				}}
			/>
			{props.children}
		</span>
	);
}

// A diagram node that behaves like a button, for the SVG maps.
export function Hotspot(props: { label: string; pressed?: boolean; onPress: () => void; children: JSX.Element }) {
	return (
		// biome-ignore lint/a11y/useSemanticElements: a <button> can't live inside an <svg>.
		<g
			role="button"
			tabindex="0"
			class="group/spot cursor-pointer outline-none"
			aria-label={props.label}
			aria-pressed={props.pressed}
			onClick={() => props.onPress()}
			onKeyDown={(e) => {
				if (e.key !== "Enter" && e.key !== " ") return;
				e.preventDefault();
				props.onPress();
			}}
		>
			{props.children}
		</g>
	);
}
