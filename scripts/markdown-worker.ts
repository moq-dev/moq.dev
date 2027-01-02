import { writeFile } from "node:fs/promises";
import { parentPort } from "node:worker_threads";
import { markdown } from "../src/lib/markdown.ts";
import { SITE } from "../src/lib/site.ts";

export type MarkdownJob = {
	id: number;
	path: string;
	html: string;
	mdPath: string;
};

export type MarkdownResult = { id: number; text: string } | { id: number; error: string };

if (parentPort) {
	const port = parentPort;
	port.on("message", async ({ id, path, html, mdPath }: MarkdownJob) => {
		try {
			const text = markdown(html, new URL(path, SITE));
			await writeFile(mdPath, text);
			port.postMessage({ id, text } satisfies MarkdownResult);
		} catch (error) {
			port.postMessage({
				id,
				error: error instanceof Error ? error.message : String(error),
			} satisfies MarkdownResult);
		}
	});
}
