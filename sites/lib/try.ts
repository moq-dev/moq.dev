import type { Broadcast } from "./broadcast";

export interface TryWatch {
	project: "try";
	broadcast: string;
	watchToken: string;
	expiresAt: Date;
}

export interface TryToken extends TryWatch {
	publishToken: string;
}

/** The try API's wire shapes: its routes, and how `expiresAt` parses to milliseconds (NaN when it isn't that shape). */
const SHAPES = {
	/** api.kixel.wtf and api.kixel.ai, with an ISO date string. */
	v1: { routes: "/v1/try", expires: (value: unknown) => (typeof value === "string" ? Date.parse(value) : Number.NaN) },
	/** api.moq.pro, with Unix seconds. */
	legacy: { routes: "/try", expires: (value: unknown) => (typeof value === "number" ? value * 1000 : Number.NaN) },
};

/** The try API a build uses, from its `.env.<mode>`. */
export interface Api {
	/** PUBLIC_API_URL */
	url: string;
	/** PUBLIC_TRY_API: the wire shape that URL serves. */
	shape: keyof typeof SHAPES;
}

const BROADCAST = /^[0123456789abcdefghjkmnpqrstvwxyz]{10}\.hang$/;

async function request(api: Api, route: string, broadcast?: string): Promise<TryToken | TryWatch> {
	if (!Object.hasOwn(SHAPES, api.shape)) throw new Error(`Unknown try API ${api.shape}: expected v1 or legacy.`);
	const { routes, expires } = SHAPES[api.shape];
	const response = await fetch(new URL(`${routes}/${route}`, api.url), {
		method: "POST",
		credentials: "omit",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(broadcast === undefined ? {} : { broadcast }),
	});
	if (!response.ok) throw new Error(`Try credentials refused (${response.status}).`);
	const token = await response.json();
	const expiresAt = expires(token?.expiresAt);
	if (
		token?.project !== "try" ||
		typeof token.broadcast !== "string" ||
		!BROADCAST.test(token.broadcast) ||
		(broadcast !== undefined && token.broadcast !== broadcast) ||
		typeof token.watchToken !== "string" ||
		!token.watchToken ||
		!Number.isFinite(expiresAt) ||
		expiresAt <= Date.now() ||
		(route === "token" && (typeof token.publishToken !== "string" || !token.publishToken))
	)
		throw new Error("Invalid try credentials.");
	return { ...token, expiresAt: new Date(expiresAt) };
}

export async function publish(api: Api): Promise<TryToken> {
	return (await request(api, "token")) as TryToken;
}

/** Mint only for our configured relay; never send a platform credential to an override. */
export async function watch(api: Api, broadcast: Broadcast, params: URLSearchParams): Promise<URLSearchParams> {
	const result = new URLSearchParams(params);
	if (broadcast.project !== "try" || params.has("jwt") || params.has("relay") || params.has("cloudflare"))
		return result;
	if (!BROADCAST.test(broadcast.name)) throw new Error("Invalid try broadcast.");
	const token = await request(api, "watch", broadcast.name);
	result.set("jwt", token.watchToken);
	return result;
}
