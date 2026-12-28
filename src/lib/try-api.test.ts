import { afterEach, expect, mock, test } from "bun:test";
import { type Api, publish, watch } from "./try-api";

const originalFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = originalFetch;
});
const broadcast = { project: "try", name: "0123456789.hang" };
const expires = Math.floor(Date.now() / 1000) + 3600;
const minted = {
	project: "try",
	broadcast: broadcast.name,
	publishToken: "publish-secret",
	watchToken: "watch-secret",
} as const;
const v1: Api = { url: "https://api.example", shape: "v1" };
const token = { ...minted, expiresAt: new Date(expires * 1000).toISOString() };
/** Each wire shape, with its routes, a valid reply, and `expiresAt` values it must refuse. */
const shapes = [
	{ api: v1, routes: "/v1/try", token, invalid: [new Date(0).toISOString(), "soon", "", expires, null, undefined] },
	{
		api: { url: "https://api.example", shape: "legacy" } satisfies Api,
		routes: "/try",
		token: { ...minted, expiresAt: expires },
		invalid: [0, token.expiresAt, String(expires), null, undefined],
	},
];
function response(value: unknown = token, status = 200) {
	const fetch = mock(async () => Response.json(value, { status }));
	globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
	return fetch;
}

for (const { api, routes, token, invalid } of shapes) {
	test(`${api.shape}: publish mints cookie-less credentials from the API`, async () => {
		const fetch = response(token);
		expect(await publish(api)).toEqual({ ...minted, expiresAt: new Date(expires * 1000) });
		const args = fetch.mock.calls[0] as unknown as [URL, RequestInit];
		expect(args[0].toString()).toBe(`https://api.example${routes}/token`);
		expect(args[1].credentials).toBe("omit");
		expect(args[1].method).toBe("POST");
	});

	test(`${api.shape}: watch only obtains a watch credential for the exact broadcast`, async () => {
		const fetch = response(token);
		const params = new URLSearchParams();
		expect((await watch(api, broadcast, params)).get("jwt")).toBe("watch-secret");
		expect(params.has("jwt")).toBe(false);
		const args = fetch.mock.calls[0] as unknown as [URL, RequestInit];
		expect(args[0].pathname).toBe(`${routes}/watch`);
		expect(JSON.parse(String(args[1].body))).toEqual({ broadcast: broadcast.name });
	});

	test(`${api.shape}: an expired or other shape's expiresAt is refused without trying another route`, async () => {
		for (const expiresAt of invalid) {
			const fetch = response({ ...token, expiresAt });
			await expect(publish(api)).rejects.toThrow("Invalid try credentials.");
			expect(fetch).toHaveBeenCalledTimes(1);
		}
	});
}

test("every build mode configures a known wire shape", async () => {
	for (const mode of ["development", "staging", "live"]) {
		const env = await Bun.file(new URL(`../../.env.${mode}`, import.meta.url)).text();
		const shape = env.match(/^PUBLIC_TRY_API="(.*)"$/m)?.[1];
		expect(shapes.map(({ api }) => api.shape as string)).toContain(shape ?? `unset in .env.${mode}`);
	}
});

test("an unknown wire shape is refused before minting", async () => {
	const fetch = response();
	for (const shape of [undefined, "v2", "toString"]) {
		await expect(publish({ url: "https://api.example", shape } as unknown as Api)).rejects.toThrow("Unknown try API");
	}
	expect(fetch).not.toHaveBeenCalled();
});

test("explicit tokens and external relays never mint platform credentials", async () => {
	const fetch = response();
	for (const params of [
		new URLSearchParams({ jwt: "supplied" }),
		new URLSearchParams({ relay: "https://other.example" }),
		new URLSearchParams({ cloudflare: "draft-16" }),
	]) {
		expect((await watch(v1, broadcast, params)).toString()).toBe(params.toString());
	}
	await watch(v1, { project: "demo", name: "bbb.hang" }, new URLSearchParams());
	expect(fetch).not.toHaveBeenCalled();
});

test("malformed broadcast names are refused before minting", async () => {
	const fetch = response();
	for (const name of ["", ".dash/x", "../demo/bbb.hang", "0123456789.hang/child"]) {
		await expect(watch(v1, { project: "try", name }, new URLSearchParams())).rejects.toThrow();
	}
	expect(fetch).not.toHaveBeenCalled();
});

test("failed or mismatched credentials fail closed", async () => {
	response({}, 429);
	await expect(publish(v1)).rejects.toThrow("429");
	for (const value of [null, {}, { ...token, project: "demo" }, { ...token, publishToken: "" }]) {
		response(value);
		await expect(publish(v1)).rejects.toThrow();
	}
	response({ ...token, broadcast: "abcdefghjk.hang" });
	await expect(watch(v1, broadcast, new URLSearchParams())).rejects.toThrow();
});
