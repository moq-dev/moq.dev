/// <reference types="astro/client" />
/// <reference path="./moq/js/common/worklet.d.ts" />

// The repo-root .env.<mode> files, read by the Astro site and by the moq.pub and moq.watch builds.
interface ImportMetaEnv {
	/** The relay to connect to, e.g. https://cdn.moq.dev. */
	readonly PUBLIC_RELAY_URL: string;
	readonly PUBLIC_API_URL: string;
	/** The try API wire shape PUBLIC_API_URL serves (sites/lib/try.ts). */
	readonly PUBLIC_TRY_API: "v1" | "legacy";
	readonly PUBLIC_PUBLISH_URL: string;
	readonly PUBLIC_WATCH_URL: string;
	/** The /voice demo's relay, which hosts its project; unset where the demo isn't set up. */
	readonly PUBLIC_VOICE_RELAY_URL?: string;
	/** The /voice demo's project on that relay; unset where the demo isn't set up. */
	readonly PUBLIC_VOICE_PROJECT?: string;
	/** The moq.dev Turnstile widget's site key; unset where the demo isn't set up. */
	readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
}
