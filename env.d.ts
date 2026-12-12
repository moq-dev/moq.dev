/// <reference types="astro/client" />
/// <reference path="./moq/js/common/worklet.d.ts" />

// The repo-root .env.<mode> files, read by the Astro site and by the moq.pub and moq.watch builds.
interface ImportMetaEnv {
	/** The relay to connect to, e.g. https://cdn.moq.dev. */
	readonly PUBLIC_RELAY_URL: string;
	readonly PUBLIC_API_URL: string;
	readonly PUBLIC_PUBLISH_URL: string;
	readonly PUBLIC_WATCH_URL: string;
}
