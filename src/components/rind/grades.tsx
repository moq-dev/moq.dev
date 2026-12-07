// What rind proves today on each report CPU: one square per operation, graded ✓, ?, ◐, or unproven.
import { For, Show } from "solid-js";
import { cpu, Figure } from "./chart";
import json from "./data/grades.json";

type Grade = "full" | "assumed" | "partial" | "unproven";
const data = json as unknown as {
	source: { rind: string; generated: string };
	hosts: { name: string; cpu: string; arch: string; measured: string }[];
	families: { section: string; name: string; ops: { id: string; grades: (Grade | null)[] }[] }[];
};

const WORDS: Record<Grade, string> = {
	full: "✓ fully proven",
	assumed: "? proven under a stated assumption",
	partial: "◐ partly proven",
	unproven: "unproven",
};
const sections = [...new Set(data.families.map((f) => f.section))];
const ops = data.families.flatMap((f) => f.ops);

// The host with the most ✓, for the headline.
const counts = data.hosts.map((_, i) => ({
	full: ops.filter((op) => op.grades[i] === "full").length,
	timed: ops.filter((op) => op.grades[i] !== null).length,
}));
const best = counts.reduce((b, c, i) => (c.full > counts[b].full ? i : b), 0);

// TODO(kixelated): the headline and kicker are placeholder copy.
export default function Grades() {
	return (
		<Figure
			kicker="Every operation, every CPU · one square each"
			number={`${counts[best].full}/${counts[best].timed}`}
			headline={
				<>
					fully proven
					<br />
					on {data.hosts[best].name}
				</>
			}
			label={`Which of rind's operations are proven on each of ${data.hosts.length} CPUs. ${data.hosts
				.map((h, i) => `${h.name}: ${counts[i].full} of ${counts[i].timed} fully proven`)
				.join("; ")}.`}
			table={{
				head: ["Operation", ...data.hosts.map((h) => h.name)],
				rows: ops.map((op) => [op.id, ...op.grades.map((g) => (g ? WORDS[g] : "not timed"))]),
			}}
			source={
				<>
					rind's <code>benchmarks/report.json</code> at{" "}
					<a href={`https://github.com/kixel-ai/rind/commit/${data.source.rind}`}>{data.source.rind.slice(0, 8)}</a>,
					which grades each operation by the code that host's CPU runs, from <code>benchmarks/verified.toml</code>. An
					operation timed at several sizes takes its weakest grade. TLS handshakes, which compose these rows, are left
					out. CPUs: {data.hosts.map((h) => `${h.name} (${cpu(h.cpu)})`).join(", ")}. The full map, with every CPU tier,
					is at <a href="https://rind.kixel.ai/verified">rind.kixel.ai/verified</a>.
				</>
			}
		>
			<div class="scroll">
				<div class="grades" style={{ "--hosts": data.hosts.length }}>
					<div />
					<For each={data.hosts}>
						{(h) => (
							<div class="host">
								{h.name}
								<small>{h.arch}</small>
							</div>
						)}
					</For>
					<For each={sections}>
						{(section) => (
							<>
								<div class="section">{section}</div>
								<For each={data.families.filter((f) => f.section === section)}>
									{(f) => (
										<>
											<div class="row">{f.name}</div>
											<For each={data.hosts}>
												{(h, i) => (
													<div class="cell">
														<span class="trio">
															<For each={f.ops}>
																{(op) => (
																	<Show when={op.grades[i()]} fallback={<i class="untimed" />}>
																		{(g) => <i class={g()} title={`${op.id} on ${h.name}: ${WORDS[g()]}`} />}
																	</Show>
																)}
															</For>
														</span>
													</div>
												)}
											</For>
										</>
									)}
								</For>
							</>
						)}
					</For>
				</div>
			</div>
			<div class="key">
				<For each={Object.entries(WORDS)}>
					{([grade, word]) => (
						<span>
							<span class="trio">
								<i class={grade} />
							</span>
							{word}
						</span>
					)}
				</For>
				<span>
					<span class="trio">
						<i class="untimed" />
					</span>
					not timed there
				</span>
			</div>
		</Figure>
	);
}
