import { describe, expect, test } from "bun:test";
import { workerFirst } from "../src/lib/site";
import { vanity } from "./vanity";

const goGet = (path: string) => vanity(new URL(`https://moq.dev${path}?go-get=1`));

describe("vanity", () => {
	test("points the go command at the mirror", async () => {
		const res = goGet("/moq");
		expect(res?.status).toBe(200);
		expect(await res?.text()).toContain(
			`<meta name="go-import" content="moq.dev/moq git https://github.com/moq-dev/moq-go">`,
		);
	});

	test("claims a package directory for its module", async () => {
		// The go command asks about the full import path, so the prefix in the tag
		// has to stay the module path rather than what was requested.
		const res = goGet("/moq-ffi/moq");
		expect(await res?.text()).toContain(`<meta name="go-import" content="moq.dev/moq-ffi mod https://go.moq.dev">`);
	});

	test("links source only for a module in a repo", async () => {
		expect(await goGet("/moq")?.text()).toContain(`<meta name="go-source"`);
		expect(await goGet("/moq-ffi")?.text()).not.toContain(`<meta name="go-source"`);
	});

	test("keeps modules with a shared prefix apart", async () => {
		expect(await goGet("/moq-ffi")?.text()).toContain("go.moq.dev");
		expect(await goGet("/moq")?.text()).not.toContain("go.moq.dev");
	});

	test("sends people to the docs", () => {
		const res = vanity(new URL("https://moq.dev/moq/subpkg"));
		expect(res?.status).toBe(302);
		expect(res?.headers.get("location")).toBe("https://pkg.go.dev/moq.dev/moq/subpkg");
	});

	test("ignores everything else", () => {
		for (const path of ["/", "/blog", "/moqadillo"]) {
			expect(vanity(new URL(`https://moq.dev${path}?go-get=1`))).toBeUndefined();
		}
	});

	// wrangler.jsonc sends only dotless paths to the Worker, so an import path containing a dot, such as
	// /moq/v1.2, never gets here. Keep published module and package paths dotless.
	test("is reachable only at dotless paths", () => {
		for (const path of ["/moq", "/moq-ffi", "/moq/subpkg", "/moq-ffi/moq/v2"]) {
			expect(workerFirst(path), path).toBe(true);
			expect(goGet(path)?.status, path).toBe(200);
		}
		for (const path of ["/moq/v1.2", "/moq-ffi/a.b/c"]) expect(workerFirst(path), path).toBe(false);
	});

	test("routes seeded paths and queries by their first segment", async () => {
		let seed = 0x5eed_6060;
		const choose = <T>(items: readonly T[]) => {
			seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
			return items[Math.floor((seed / 2 ** 32) * items.length)];
		};
		const origins = new Map([
			["moq", "git https://github.com/moq-dev/moq-go"],
			["moq-ffi", "mod https://go.moq.dev"],
		]);
		const outcomes = { served: 0, redirected: 0, ignored: 0 };
		for (let round = 0; round < 1000; round++) {
			const first = choose(["moq", "moq-ffi", "moq", "moq-ffi", "moq-", "moq-ff", "moq-ffi2", "moqs", "MOQ", "mo", ""]);
			const rest = choose(["", "/", "/moq", "/moq-ffi", "/sub/pkg", "//x", "/caf%C3%A9", "/a%2Fb"]);
			const [query, go] = choose([
				["", false],
				["?go-get=1", true],
				["?x=2&go-get=1", true],
				["?go-get=0", false],
				["?go-get=", false],
				["?go-get=11", false],
				["?Go-Get=1", false],
				["?x=go-get=1", false],
			] as const);
			const url = new URL(`https://${choose(["moq.dev", "new.moq.dev"])}/${first}${rest}${query}`);
			const res = vanity(url);
			const origin = origins.get(first);
			if (!origin) {
				outcomes.ignored++;
				expect(res, url.href).toBeUndefined();
			} else if (go) {
				outcomes.served++;
				expect(res?.status, url.href).toBe(200);
				expect(await res?.text(), url.href).toContain(`<meta name="go-import" content="moq.dev/${first} ${origin}">`);
			} else {
				outcomes.redirected++;
				expect(res?.status, url.href).toBe(302);
				expect(res?.headers.get("location"), url.href).toBe(`https://pkg.go.dev/moq.dev/${first}${rest}`);
			}
		}
		expect(Math.min(...Object.values(outcomes))).toBeGreaterThan(50);
	});
});
