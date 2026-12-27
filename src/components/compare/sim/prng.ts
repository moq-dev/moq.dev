// Numerical Recipes LCG. All uint32 seeds (including zero) have the full period.
export function jitterSource(seed: number) {
	if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) throw new RangeError("Expected a uint32 seed");
	let state = seed;
	return (maxMs: number) => {
		state = (Math.imul(1664525, state) + 1013904223) >>> 0;
		return Math.floor((state / 2 ** 32) * (maxMs + 1));
	};
}
