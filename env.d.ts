/// <reference types="astro/client" />
/// <reference path="./moq/js/common/worklet.d.ts" />

interface ImportMetaEnv {
	readonly PUBLIC_RELAY_URL: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
