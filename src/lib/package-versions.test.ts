import { expect, test } from "bun:test";

// Nested resolutions have different keys, but every tuple starts with the resolved name@version.
const lock = Bun.JSONC.parse(await Bun.file(new URL("../../bun.lock", import.meta.url)).text()) as {
	packages: Record<string, [string, ...unknown[]]>;
};
const resolutions = Object.values(lock.packages).map(([id]) => id);
const names = [
	...new Set(resolutions.filter((id) => id.startsWith("@moq/")).map((id) => id.slice(0, id.lastIndexOf("@")))),
].sort();

for (const name of names) {
	test(`${name} resolves once across the site and demos`, () => {
		expect(resolutions.filter((id) => id.startsWith(`${name}@`))).toHaveLength(1);
	});
}
