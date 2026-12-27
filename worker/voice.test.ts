import { afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import * as Auth from "@moq/auth";
import * as Voice from "../src/lib/voice";
import worker from "./index";
import { address } from "./voice";

type Env = Parameters<typeof worker.fetch>[1];

const PROJECT = "pvoicetest";
const SECRET = "turnstile-secret";
const PASS = "passes-the-challenge";

let key: Auth.Key;
beforeAll(async () => {
	// The live key's algorithm.
	key = await Auth.Key.generate("ES256");
});

// Cloudflare's rate limiting binding, counting per key within one window.
const limiter = (limit: number) => {
	const seen = new Map<string, number>();
	return {
		limit: async ({ key }: { key: string }) => {
			seen.set(key, (seen.get(key) ?? 0) + 1);
			return { success: (seen.get(key) ?? 0) <= limit };
		},
	};
};

const env = (overrides: Partial<Env> = {}): Env =>
	({
		VOICE_PROJECT: PROJECT,
		VOICE_KEY: JSON.stringify(key),
		TURNSTILE_SECRET_KEY: SECRET,
		VOICE_RATE_LIMIT: limiter(2),
		...overrides,
	}) as Env;

// Turnstile's siteverify, passing only PASS sent with our secret, and recording each form.
const verifies: FormData[] = [];
const siteverify = () =>
	spyOn(globalThis, "fetch").mockImplementation((async (_url: string, init: RequestInit) => {
		const form = init.body as FormData;
		verifies.push(form);
		const success = form.get("secret") === SECRET && form.get("response") === PASS;
		return Response.json({ success });
	}) as typeof fetch);

afterEach(() => {
	verifies.length = 0;
});

const mint = (e: Env, init: { ip?: string; challenge?: unknown; method?: string } = {}) =>
	worker.fetch(
		new Request("https://moq.dev/voice/token", {
			method: init.method ?? "POST",
			headers: { "CF-Connecting-IP": init.ip ?? "203.0.113.7", "Content-Type": "application/json" },
			body:
				init.method === "GET" ? undefined : JSON.stringify({ challenge: "challenge" in init ? init.challenge : PASS }),
		}),
		e,
	);

const decode = (token: string) => JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());

describe("POST /voice/token", () => {
	test("mints a token that reaches only its own call", async () => {
		using _ = siteverify();
		const res = await mint(env());
		expect(res.status).toBe(200);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		const ticket = (await res.json()) as Voice.Ticket;
		expect(ticket.project).toBe(PROJECT);
		expect(ticket.id).toMatch(Voice.SESSION_ID);

		// The exact grant on the wire, using the 0.22 role names.
		const now = Date.now() / 1000;
		// The signer orders patterns, so compare the subscribe list as a set.
		const payload = decode(ticket.token);
		expect({ ...payload, subscribe: payload.subscribe.toSorted() }).toEqual({
			root: PROJECT,
			publish: [`${Voice.caller(ticket.id)}/**`],
			subscribe: [`${Voice.agent(ticket.id)}/**`, `${Voice.STATUS}/**`].toSorted(),
			exp: payload.exp,
		});
		expect(payload.exp).toBeGreaterThan(now + Voice.TOKEN_SECS - 5);
		expect(payload.exp).toBeLessThanOrEqual(now + Voice.TOKEN_SECS + 1);

		// And as a relay reads it: signed by the project key, granting nothing beside the call.
		const claims = await Auth.Key.verify(Auth.Key.public(key), ticket.token);
		const at = (path: string) => Auth.Claims.authorize(claims, `${PROJECT}/${path}`);
		expect(at(Voice.caller(ticket.id)).publish.matches("")).toBe(true);
		expect(at(Voice.agent(ticket.id)).subscribe.matches("")).toBe(true);
		expect(at(Voice.STATUS).subscribe.matches("")).toBe(true);
		expect(at(Voice.agent(ticket.id)).publish.matches("")).toBe(false);
		expect(at(Voice.caller(ticket.id)).subscribe.matches("")).toBe(false);
		const other = "0123456789abcdef";
		expect(() => at(Voice.caller(other))).toThrow();
		expect(() => at(Voice.agent(other))).toThrow();

		// Verified with our secret and the caller's address.
		expect(verifies.map((form) => [form.get("secret"), form.get("response"), form.get("remoteip")])).toEqual([
			[SECRET, PASS, "203.0.113.7"],
		]);
	});

	test("hands every call its own session", async () => {
		using _ = siteverify();
		const e = env();
		const ids = await Promise.all(
			["198.51.100.1", "198.51.100.2"].map(async (ip) => ((await (await mint(e, { ip })).json()) as Voice.Ticket).id),
		);
		expect(ids[0]).not.toBe(ids[1]);
	});

	test("refuses a failed or missing challenge", async () => {
		using _ = siteverify();
		for (const challenge of ["wrong", "", undefined, 7, "x".repeat(2049)]) {
			const res = await mint(env(), { challenge });
			expect(res.status).toBe(403);
			expect(await res.json()).toEqual({ error: "challenge" });
		}
		// Only the well-formed one reached Turnstile.
		expect(verifies.map((form) => form.get("response"))).toEqual(["wrong"]);
	});

	test("refuses an address over its limit, counting an IPv6 /64 as one", async () => {
		using _ = siteverify();
		const e = env();
		const statuses = async (ips: string[]) => {
			const out: number[] = [];
			for (const ip of ips) out.push((await mint(e, { ip })).status);
			return out;
		};
		expect(await statuses(["203.0.113.9", "203.0.113.9", "203.0.113.9"])).toEqual([200, 200, 429]);
		expect(await statuses(["2001:db8:1:2::1", "2001:db8:1:2:ffff::7", "2001:db8:1:2:a:b:c:d"])).toEqual([
			200, 200, 429,
		]);
		expect(await statuses(["203.0.113.10", "2001:db8:1:3::1"])).toEqual([200, 200]);
		// The limit comes first, so a refused caller never costs a siteverify call.
		expect(verifies).toHaveLength(6);
		const refused = await mint(e, { ip: "203.0.113.9" });
		expect(await refused.json()).toEqual({ error: "rate_limited" });
	});

	test("refuses where the demo isn't set up", async () => {
		using _ = siteverify();
		for (const missing of ["VOICE_PROJECT", "VOICE_KEY", "TURNSTILE_SECRET_KEY"] as const) {
			const res = await mint(env({ [missing]: undefined }));
			expect(res.status).toBe(503);
			expect(await res.json()).toEqual({ error: "unconfigured" });
		}
		expect(verifies).toHaveLength(0);
	});

	test("answers only POST", async () => {
		const res = await mint(env(), { method: "GET" });
		expect(res.status).toBe(405);
		expect(res.headers.get("Allow")).toBe("POST");
	});
});

describe("address", () => {
	test("keys IPv4 by address and IPv6 by its /64", () => {
		expect(address("203.0.113.7")).toBe("203.0.113.7");
		expect(address("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
		expect(address("2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
		expect(address("2001:db8::1")).toBe("2001:db8:0:0::/64");
		expect(address("::1")).toBe("0:0:0:0::/64");
	});
});
