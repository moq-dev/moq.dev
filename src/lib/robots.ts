// Staging serves the same pages as moq.dev, so search engines must not index it. Static assets carry
// the header through dist/_headers (scripts/headers.ts); Worker responses skip _headers, so each
// Worker adds it too when its wrangler env sets `NOINDEX`.

/** The header that keeps a staging response out of search indexes. */
export const NOINDEX = { name: "X-Robots-Tag", value: "noindex" } as const;

/** A build mode `just build` accepts. */
export type Mode = "staging" | "live";

/** The `_headers` file a build of `mode` ships: on staging, `headers` plus a rule marking every path noindex. */
export function headersFor(mode: Mode, headers: string): string {
	switch (mode) {
		case "live":
			return headers;
		case "staging":
			return `${[headers.trimEnd(), `# Staging only: keep every asset out of search indexes.\n/*\n\t${NOINDEX.name}: ${NOINDEX.value}`].filter(Boolean).join("\n\n")}\n`;
	}
}

/** `response`, marked noindex when the Worker runs on staging. */
export function noindex(response: Response, env: { NOINDEX?: boolean }): Response {
	if (!env.NOINDEX) return response;
	const marked = new Response(response.body, response);
	marked.headers.set(NOINDEX.name, NOINDEX.value);
	return marked;
}
