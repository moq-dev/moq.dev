// POST /voice/token: one /voice call's relay token. A caller passes Turnstile and a per-address
// rate limit, and gets a fresh session id with a short JWT on the voice demo's moq.pro project that
// publishes only its caller broadcast and watches only that call's agent reply and the status.

import * as Auth from "@moq/auth";
import * as Voice from "../src/lib/voice";

export interface VoiceEnv {
	/** The voice demo's moq.pro project id, the token root. Unset where the demo isn't set up. */
	VOICE_PROJECT?: string;
	/** A signing key on that project, as a JWK. A secret. */
	VOICE_KEY?: string;
	/** The moq.dev Turnstile widget's secret key. A secret. */
	TURNSTILE_SECRET_KEY?: string;
	/** Cloudflare's rate limiting binding, keyed per address. */
	VOICE_RATE_LIMIT: { limit: (options: { key: string }) => Promise<{ success: boolean }> };
}

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// Turnstile tokens are at most 2048 characters.
const MAX_CHALLENGE = 2048;

export async function ticket(request: Request, env: VoiceEnv): Promise<Response> {
	if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
	const { VOICE_PROJECT: project, VOICE_KEY: jwk, TURNSTILE_SECRET_KEY: secret } = env;
	if (!project || !jwk || !secret) return refuse("unconfigured", 503);

	// Cloudflare sets this on every request; a Worker without it is misconfigured.
	const ip = request.headers.get("CF-Connecting-IP");
	if (!ip) throw new Error("request has no CF-Connecting-IP");
	if (!(await env.VOICE_RATE_LIMIT.limit({ key: address(ip) })).success) return refuse("rate_limited", 429);

	const body: unknown = await request.json().catch(() => undefined);
	const challenge = (body as { challenge?: unknown } | undefined)?.challenge;
	if (typeof challenge !== "string" || !challenge || challenge.length > MAX_CHALLENGE) return refuse("challenge", 403);

	const form = new FormData();
	form.set("secret", secret);
	form.set("response", challenge);
	form.set("remoteip", ip);
	const verified = await fetch(SITEVERIFY, { method: "POST", body: form });
	if (!verified.ok) throw new Error(`Turnstile siteverify answered ${verified.status}`);
	if (((await verified.json()) as { success?: unknown }).success !== true) return refuse("challenge", 403);

	const id = Voice.sessionId();
	const expiresAt = Math.floor(Date.now() / 1000) + Voice.TOKEN_SECS;
	// Each grant is the broadcast and anything beneath it, written as the legacy prefix form every
	// relay version reads, like moq.pro's own /try/token.
	const token = await Auth.Key.sign(Auth.Key.parse(jwk), {
		root: project,
		publish: [`${Voice.caller(id)}/**`],
		subscribe: [`${Voice.agent(id)}/**`, `${Voice.STATUS}/**`],
		exp: expiresAt,
	});
	const result: Voice.Ticket = { project, id, token, expiresAt };
	return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

function refuse(error: Voice.Refusal, status: number): Response {
	return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

// The rate limit's key for an address: an IPv6 host holds a whole /64, so it counts as one.
export function address(ip: string): string {
	if (!ip.includes(":")) return ip;
	const [head = "", tail] = ip.split("::");
	const left = head ? head.split(":") : [];
	const right = tail ? tail.split(":") : [];
	const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
	return `${groups
		.slice(0, 4)
		.map((group) => Number.parseInt(group, 16).toString(16))
		.join(":")}::/64`;
}
