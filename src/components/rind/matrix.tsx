// Speed and proof in one grid: every algorithm family for every library on one CPU. Each cell is a bar
// shaded by the library's time over the fastest's, smallest input to largest (or across the family's
// operations), and marked with its proof; unproven bars fade.
import { createSignal, For, Show } from "solid-js";
import { cpu, Figure, geomean, name, times } from "./chart";
import json from "./data/matrix.json";

type Grade = "full" | "assumed" | "partial" | "unproven";
type Cell = { grade: Grade; ratios: (number | null)[] } | null;
const data = json as unknown as {
	source: { rind: string; generated: string };
	libraries: { id: string; name: string }[];
	families: { section: string; name: string; stops: string[] }[];
	hosts: { name: string; cpu: string; arch: string; measured: string; cells: Cell[][] }[];
};
const sections = [...new Set(data.families.map((f) => f.section))];
const libs = data.libraries.map((l) => l.id);

// ◐ is drawn in CSS: most fonts lack it, and the fallback renders tiny.
const GLYPHS: Record<Grade, string> = { full: "✓", assumed: "?", partial: "", unproven: "" };
const WORDS: Record<Grade, string> = {
	full: "fully proven",
	assumed: "proven under a stated assumption",
	partial: "partly proven",
	unproven: "unproven",
};

// The speed ramp: green at the fastest, red past 8×, interpolated on a log scale between the
// launch post's band colors.
const RAMP: [number, [number, number, number]][] = [
	[1, [34, 197, 94]],
	[1.25, [132, 204, 22]],
	[1.5, [234, 179, 8]],
	[2, [245, 158, 11]],
	[4, [249, 115, 22]],
	[8, [239, 68, 68]],
	[16, [185, 28, 28]],
];
function color(ratio: number) {
	const r = Math.min(Math.max(ratio, 1), 16);
	const i = RAMP.findIndex(([edge]) => r <= edge);
	if (i <= 0) return `rgb(${RAMP[0][1].join(" ")})`;
	const [a, ca] = RAMP[i - 1];
	const [b, cb] = RAMP[i];
	const t = Math.log(r / a) / Math.log(b / a);
	return `rgb(${ca.map((c, k) => Math.round(c + (cb[k] - c) * t)).join(" ")})`;
}
const gradient = (ratios: (number | null)[]) => {
	const at = ratios.filter((r) => r !== null);
	return at.length === 1 ? color(at[0]) : `linear-gradient(90deg, ${at.map(color).join(", ")})`;
};
const KEY = `linear-gradient(90deg, ${RAMP.map(([r]) => color(r)).join(", ")})`;

// Fastest or within 10%, by the geometric mean over the family's sizes or operations.
const fast = (c: NonNullable<Cell>) => geomean(c.ratios.filter((r) => r !== null)) <= 1.1;

// TODO(kixelated): the kicker and headline are placeholder copy.
export default function Matrix() {
	const [host, setHost] = createSignal(0);
	const h = () => data.hosts[host()];
	// Families each library offers here where it's both within 10% and fully proven.
	const both = (lib: number) =>
		h().cells.filter((row) => row[lib] && row[lib].grade === "full" && fast(row[lib])).length;
	const offered = (lib: number) => h().cells.filter((row) => row[lib]).length;
	const rivals = () => Math.max(...libs.slice(1).map((_, i) => both(i + 1)));

	return (
		<Figure
			kicker="Speed × proof · every library, one CPU"
			number={`${both(0)}/${offered(0)}`}
			headline={
				<>
					fastest <em>and</em> proven on {h().name}.
					<br />
					Every other library: {rivals()}.
				</>
			}
			label={`For each algorithm family and library on ${data.hosts.map((x) => x.name).join(", ")}: its time over the fastest library's, and whether it's proven. On ${data.hosts[0].name}, rind is within 10% of the fastest and fully proven in ${both(0)} of ${offered(0)} families.`}
			table={{
				head: ["CPU", "Family", "Library", "Proof", "Time over the fastest"],
				rows: data.hosts.flatMap((x) =>
					data.families.flatMap((f, fi) =>
						libs.flatMap((lib, li) => {
							const c = x.cells[fi][li];
							if (!c) return [];
							const speed = f.stops.flatMap((s, si) => (c.ratios[si] === null ? [] : `${s} ${times(c.ratios[si])}`));
							return [[x.name, f.name, name(lib), WORDS[c.grade], speed.join(", ")]];
						}),
					),
				),
			}}
			source={
				<>
					rind's <code>benchmarks/report.json</code> at{" "}
					<a href={`https://github.com/kixel-ai/rind/commit/${data.source.rind}`}>{data.source.rind.slice(0, 8)}</a>.
					Each bar is the library's time over the fastest library's at each input size, smallest first, or at each of
					the family's operations, the geometric mean over its variants (seal and open, key sizes). A family is ✓ or ?
					only when every operation is; ◐ when only some are proven. Proofs are the report's, by the code each CPU runs,
					from <code>benchmarks/verified.toml</code>; timings are from{" "}
					{[...new Set(data.hosts.map((x) => x.measured))].sort().join(" to ")}. TLS handshakes, which compose these
					rows, are left out. CPUs: {data.hosts.map((x) => `${x.name} (${cpu(x.cpu)})`).join(", ")}. The per-operation
					report is at <a href="https://rind.kixel.ai">rind.kixel.ai</a>.
				</>
			}
		>
			<div class="tabs" role="tablist">
				<For each={data.hosts}>
					{(x, i) => (
						<button type="button" role="tab" aria-selected={host() === i()} onClick={() => setHost(i())}>
							{x.name}
						</button>
					)}
				</For>
			</div>
			<div class="scroll">
				<div class="heat matrix" style={{ "--libs": libs.length }}>
					<div />
					<For each={data.libraries}>{(l, i) => <div class={i() ? "lib head" : "lib head me"}>{name(l.id)}</div>}</For>
					<For each={sections}>
						{(section) => (
							<>
								<div class="section">{section}</div>
								<For each={data.families}>
									{(f, fi) => (
										<Show when={f.section === section}>
											<div class="row">{f.name}</div>
											<For each={libs}>
												{(lib, li) => {
													const c = () => h().cells[fi()][li()];
													return (
														<div class={li() ? "cell" : "cell me"}>
															<Show when={c()}>
																{(c) => (
																	<span
																		class={`speed ${c().grade}`}
																		title={`${f.name}, ${name(lib)} on ${h().name}: ${WORDS[c().grade]}; ${f.stops
																			.flatMap((s, si) => {
																				const r = c().ratios[si];
																				return r === null ? [] : `${s} ${times(r)}`;
																			})
																			.join(", ")}`}
																	>
																		<i class="shade" style={{ background: gradient(c().ratios) }} />
																		<b>{GLYPHS[c().grade]}</b>
																	</span>
																)}
															</Show>
														</div>
													);
												}}
											</For>
										</Show>
									)}
								</For>
							</>
						)}
					</For>
				</div>
			</div>
			<div class="key">
				<span>
					<i class="shade ramp" style={{ background: KEY }} />
					fastest → 16× slower, smallest input → largest
				</span>
				<span>
					<b class="glyph full">✓</b> fully proven
				</span>
				<span>
					<b class="glyph assumed">?</b> under an assumption
				</span>
				<span>
					<b class="glyph partial" /> partly proven
				</span>
				<span>
					<span class="speed unproven">
						<i class="shade" style={{ background: KEY }} />
					</span>
					unproven
				</span>
			</div>
		</Figure>
	);
}
