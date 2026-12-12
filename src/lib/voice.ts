// The /voice demo's broadcasts inside its moq.pro project, shared by the Worker that mints each
// call's token (worker/voice.ts) and the page that dials with it. They are the default prefixes of
// the voice worker in moq-dev/moq demo/voice (VOICE_REQUEST_PREFIX and VOICE_RESPONSE_PREFIX).

/** The worker's live capacity snapshot, a hidden broadcast with one `status` track. */
export const STATUS = "voice/status";

/** A session id as the voice worker accepts it: 16 lowercase letters and digits. */
export const SESSION_ID = /^[a-z0-9]{16}$/;

/** Where the caller publishes its microphone and RTVI messages. */
export const caller = (id: string) => `viewer/voice/${id}.hang`;

/** Where the voice worker publishes its reply. */
export const agent = (id: string) => `voice/${id}.hang`;

// How long a call token lasts. The relay ends a session when its token expires, so it covers the
// worker's 300 s call limit plus the 20 s pickup wait, and also caps a token at one call's worth.
export const TOKEN_SECS = 360;

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A fresh random session id, drawn without modulo bias. */
export function sessionId(): string {
	// 252 is the largest multiple of 36 below 256.
	let out = "";
	while (out.length < 16) {
		for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
			if (byte < 252 && out.length < 16) out += ALPHABET[byte % ALPHABET.length];
		}
	}
	return out;
}

/** What POST /voice/token answers: one call's session and the token that reaches only it. */
export interface Ticket {
	project: string;
	id: string;
	token: string;
	expiresAt: number;
}

/** Why the Worker refused a ticket. */
export type Refusal = "unconfigured" | "rate_limited" | "challenge";
