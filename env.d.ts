/// <reference types="astro/client" />
/// <reference path="./moq/js/common/worklet.d.ts" />

interface ImportMetaEnv {
	readonly PUBLIC_RELAY_URL: string;
	/** The /voice demo's moq.pro project id; unset where the demo isn't set up. */
	readonly PUBLIC_VOICE_PROJECT?: string;
	/** The moq.dev Turnstile widget's site key; unset where the demo isn't set up. */
	readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
