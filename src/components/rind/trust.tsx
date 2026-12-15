// Where the slop goes: what an agent wrote, what a machine checks, and what a reader still has to trust,
// as proofs/README.md's trust base lists it.
import { For } from "solid-js";
import { Figure } from "./chart";
import proofs from "./data/proofs.json";

const last = proofs.days[proofs.days.length - 1];
const thousands = (n: number) => `${Math.round(n / 1000)}k`;

interface Box {
	title: string;
	detail: string;
}

const WROTE: Box[] = [
	{ title: "The Rust", detail: "APIs, glue, key parsing, CPU dispatch" },
	{ title: "The assembly", detail: "or copied it from s2n-bignum, aws-lc, verified-garbage, …" },
	{ title: "The Lean proofs", detail: `${thousands(last.lean)} lines, ${thousands(last.theorems)} theorems` },
	{ title: "The HOL Light proofs", detail: `${thousands(last.hol)} lines, for rind's own assembly` },
];

const CHECKS: Box[] = [
	{ title: "Charon + Aeneas", detail: "translate the Rust into Lean, so proofs are about the real code" },
	{ title: "admin/prove bytes", detail: "the release build holds the exact bytes each proof is about" },
	{ title: "Cosimulation", detail: "every instruction model runs against the real CPU, SDE, or qemu" },
	{ title: "Axioms.lean", detail: "pins what each theorem rests on; growing it fails the build" },
	{ title: "Lean's kernel", detail: "replays every step of every proof" },
];

const TRUST: Box[] = [
	{ title: "The specs", detail: "FIPS and RFCs, transliterated to Lean, run against published test vectors" },
	{ title: "The checkers", detail: "Lean's kernel and HOL Light's" },
	{ title: "The models", detail: "Aeneas's meaning of Rust; each ISA's meaning of an instruction" },
	{ title: "Published proofs", detail: "s2n-bignum, Vale/HACL*, aws-lc-verification, imported one axiom each" },
	{ title: "The CPU", detail: "does what its manual says" },
];

function Column(props: { kind: string; heading: string; sub: string; boxes: Box[] }) {
	return (
		<div class={`col ${props.kind}`}>
			<div class="heading">
				{props.heading}
				<small>{props.sub}</small>
			</div>
			<For each={props.boxes}>
				{(b) => (
					<div class="box">
						<b>{b.title}</b>
						<span class="detail">{b.detail}</span>
					</div>
				)}
			</For>
		</div>
	);
}

// TODO(kixelated): the headline and column headings are placeholder copy.
export default function Trust() {
	return (
		<Figure
			kicker="Who checks the slop"
			headline={
				<>
					Claude writes it. Lean checks it.
					<br />
					You read the spec.
				</>
			}
			label="Agents wrote rind's Rust, assembly, and proofs. Machines check them: Aeneas translates the Rust to Lean, byte checks tie proofs to the release build, cosimulation tests the instruction models, and Lean's kernel checks every proof. What a reader still trusts: the specs, the proof checkers, the language and instruction models, a few published proofs, and the CPU."
			table={{
				head: ["Written by an agent", "Checked by a machine", "Trusted"],
				rows: Array.from({ length: Math.max(WROTE.length, CHECKS.length, TRUST.length) }, (_, i) =>
					[WROTE[i], CHECKS[i], TRUST[i]].map((b) => (b ? `${b.title}: ${b.detail}` : "")),
				),
			}}
			source={
				<>
					rind's <a href="https://github.com/kixel-ai/rind/blob/main/proofs/README.md">proofs/README.md</a>, whose trust
					base table lists everything a theorem trusts and what checks each item. Line counts from <code>proofs/</code>{" "}
					on {last.date}.
				</>
			}
		>
			<div class="trust">
				<Column kind="wrote" heading="Slop" sub="written by agents, nobody has to read it" boxes={WROTE} />
				<div class="arrow" aria-hidden="true">
					→
				</div>
				<Column kind="checks" heading="Checked" sub="by a machine, before every release" boxes={CHECKS} />
				<div class="arrow" aria-hidden="true">
					→
				</div>
				<Column kind="trusted" heading="Trusted" sub="what you still have to believe" boxes={TRUST} />
			</div>
		</Figure>
	);
}
