import { readdirSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";

// Both packages ship libav alongside their worklets. They share one /assets/ directory.
export function media(): Plugin {
	const files = new Map<string, Buffer>();
	for (const pkg of ["@moq/watch", "@moq/publish"]) {
		const dir = new URL("./assets/", import.meta.resolve(pkg));
		for (const name of readdirSync(dir)) {
			const source = readFileSync(new URL(name, dir));
			const previous = files.get(name);
			if (previous && !previous.equals(source)) throw new Error(`Conflicting MoQ asset: ${name}`);
			files.set(name, source);
		}
	}

	return {
		name: "moq-media",
		buildStart() {
			if (this.environment.mode !== "build") return;
			for (const [name, source] of files) {
				this.emitFile({ type: "asset", fileName: `assets/${name}`, source });
			}
		},
		configureServer(server) {
			server.middlewares.use("/assets", (req, res, next) => {
				const name = req.url?.slice(1).split("?")[0];
				if (!name || !files.has(name)) return next();
				res.setHeader("Content-Type", name.endsWith(".wasm") ? "application/wasm" : "text/javascript");
				res.end(files.get(name));
			});
		},
	};
}
