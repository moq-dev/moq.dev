import { expect, test } from "bun:test";

// Nested resolutions have different keys, but every tuple starts with the resolved name@version.
const lock = Bun.JSONC.parse(await Bun.file(new URL("../../bun.lock", import.meta.url)).text()) as {
	packages: Record<string, [string, ...unknown[]]>;
};
const resolutions = Object.values(lock.packages).map(([id]) => id);

for (const name of ["@moq/watch", "@moq/publish", "@moq/signals"]) {
	test(`${name} resolves once across the site and demos`, () => {
		expect(resolutions.filter((id) => id.startsWith(`${name}@`))).toHaveLength(1);
	});
}
