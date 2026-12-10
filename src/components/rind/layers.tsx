// How a single crypto operation gets proven from spec down to CPU instructions, separating what
// rind borrows from upstream from what agents wrote from scratch.
import { For } from "solid-js";
import { Figure } from "./chart";

interface Layer {
	kind: "spec" | "invented" | "borrowed" | "hardware";
	tag: string;
	title: string;
	detail: string;
	link: string;
}

const LAYERS: Layer[] = [
	{
		kind: "spec",
		tag: "You read this",
		title: "1. The standard (target equation)",
		detail:
			"FIPS 197, RFC 7748, FIPS 203/204 transliterated into Lean. Short enough for a human to audit, and tested against official NIST and RFC test vectors.",
		link: "Lean's kernel checks the Rust matches this spec for every possible input",
	},
	{
		kind: "invented",
		tag: "Written for rind (~300k lines Lean)",
		title: "2. Rind's Rust glue",
		detail:
			"Public APIs, key parsing (DER, PKCS#8, SPKI), padding, length checks, and CPU feature dispatch. Charon + Aeneas mechanically translate the real Rust into Lean.",
		link: "Calls into the hot assembly routines below, with Axioms.lean pinning every import",
	},
	{
		kind: "borrowed",
		tag: "Borrowed + newly proven (~91k lines HOL Light)",
		title: "3. Hot assembly kernels",
		detail:
			"Imported where upstream already proved them (AWS s2n-bignum, HACL*/Vale, aws-lc, pyca/verified-garbage). Newly proven from scratch where nobody had (VAES AES-GCM, AVX2 SHA-2, SSSE3 ChaCha20, Armv7).",
		link: "admin/prove bytes checks the shipped release binary holds the exact bytes proven",
	},
	{
		kind: "hardware",
		tag: "Checked on hardware",
		title: "4. CPU instruction models",
		detail: "Formal descriptions of what each x86_64 and aarch64 instruction does to registers, flags, and memory.",
		link: "Cosimulated against real CPUs, Intel SDE, and QEMU",
	},
];

// One operation's proof stack, top (spec) to bottom (silicon).
export default function Layers() {
	return (
		<Figure
			kicker="How Rust and assembly get into Lean"
			headline={
				<>
					From FIPS spec to silicon:
					<br />
					what's borrowed, what's new
				</>
			}
			label="How one rind operation is proven across four layers: the standard transliterated to Lean, rind's Rust translated by Charon and Aeneas and proven in Lean, the hot assembly either imported from upstream proofs or newly proven in HOL Light and byte-checked against the release build, and CPU instruction models cosimulated against real hardware."
			table={{
				head: ["Layer", "Origin", "What lives here", "How it connects"],
				rows: LAYERS.map((l) => [l.title, l.tag, l.detail, l.link]),
			}}
			source={
				<>
					Architecture of rind's verification stack from{" "}
					<a href="https://github.com/kixel-ai/rind/blob/main/proofs/README.md">proofs/README.md</a>.
				</>
			}
		>
			<div class="layers">
				<For each={LAYERS}>
					{(l, i) => (
						<>
							<div class={`layer ${l.kind}`}>
								<div class="layer-head">
									<b class="layer-title">{l.title}</b>
									<span class="tag">{l.tag}</span>
								</div>
								<p class="detail">{l.detail}</p>
							</div>
							{i() < LAYERS.length - 1 && (
								<div class="bridge" aria-hidden="true">
									<span class="bridge-arrow">↓</span>
									<small>{l.link}</small>
								</div>
							)}
						</>
					)}
				</For>
			</div>
		</Figure>
	);
}
