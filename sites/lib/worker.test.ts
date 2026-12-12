import { expect, test } from "bun:test";
import { handler } from "./worker";

const worker = handler();

/** A stand-in for the Vite build: only the page exists, behind immutable headers as Cloudflare's are. */
const env = (NOINDEX?: boolean) => ({
	NOINDEX,
	ASSETS: {
		fetch: async (request: Request) => {
			if (new URL(request.url).pathname !== "/") return new Response("not found", { status: 404 });
			return fetch("data:text/html,<h1>player</h1>");
		},
	},
});

test("marks every response noindex on staging only", async () => {
	for (const path of ["/", "/demo/bbb.hang", "/?project=demo&name=bbb.hang"]) {
		const live = await worker.fetch(new Request(`https://moq.watch${path}`), env());
		expect(live.headers.get("x-robots-tag")).toBeNull();
		const staging = await worker.fetch(new Request(`https://new.moq.watch${path}`), env(true));
		expect(staging.headers.get("x-robots-tag")).toBe("noindex");
		expect(staging.status).toBe(live.status);
		expect(staging.headers.get("location")).toBe(live.headers.get("location"));
	}
});
