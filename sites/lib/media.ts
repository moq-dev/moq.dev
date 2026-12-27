import { readdirSync, readFileSync } from "node:fs";
import { libav } from "@moq/common/vite-plugin-libav";
import { worklet } from "@moq/common/vite-plugin-worklet";
import type { Plugin } from "vite";

// All three sites point their players at /assets/. The worklet plugin handles both
// modes, but libav only emits the audio fallback's worker and wasm during builds.
export function media(): Plugin[] {
	return [
		worklet(),
		libav(),
		{
			name: "libav-dev",
			configureServer(server) {
				const dir = new URL(".", import.meta.resolve("@moq/libav"));
				for (const name of readdirSync(dir).filter((file) => file.includes(".wasm."))) {
					const file = new URL(name, dir);
					server.middlewares.use(`/assets/${name}`, (_req, res) => {
						res.setHeader("Content-Type", name.endsWith(".wasm") ? "application/wasm" : "text/javascript");
						res.end(readFileSync(file));
					});
				}
			},
		},
	];
}
