// Prints AI crawler and agent traffic to the moq.dev zone as Markdown, for the monthly check in
// quest/m2/agent-traffic.md. Reads two Cloudflare tokens from the environment (`just agent-traffic`
// fills them from bws):
//
//   CLOUDFLARE_OBSERVABILITY_TOKEN  GraphQL Analytics: requests, statuses, paths, Worker invocations
//   CLOUDFLARE_ADMIN_TOKEN          the zone's Crawler Hints flag
//
//   bun tools/agent-traffic/report.ts [end]   7 days before `end` (YYYY-MM-DD, UTC), default today
export {};

const ZONE = "6e4171f84c4faa5bb2c9549723eda5d7";
const ACCOUNT = "dd618f5dbd5da77b8296f1613c301f5c";
const WORKER = "moq-dev";
const DAYS = 7;
// Row limit for every grouped query; a query that fills it is truncated, so the report fails.
const LIMIT = 1000;

// The zone also serves doc.moq.dev, apt.moq.dev, and others; these are the sites the check is for.
const HOSTS = ["moq.dev", "doc.moq.dev", "new.moq.dev"];

// Matched as user-agent substrings. The `*-User` agents fetch while answering a person, so they
// are the closest proxy for citations.
const BOTS = [
	"GPTBot",
	"OAI-SearchBot",
	"ChatGPT-User",
	"ClaudeBot",
	"Claude-User",
	"PerplexityBot",
	"bingbot",
	"Googlebot",
];

// Fetched by answer engines on moq.dev.
const PATHS = ["/llms.txt", "/sitemap.xml", "/robots.txt"];

const env = (name: string) => {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not set; run \`just agent-traffic\``);
	return value;
};

async function cloudflare(path: string, token: string, init: RequestInit = {}) {
	const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
		...init,
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
	});
	const body = await res.json();
	if (!res.ok || body.errors?.length) throw new Error(`${path}: ${res.status} ${JSON.stringify(body.errors)}`);
	return body;
}

type Group = { count: number; avg: { sampleInterval: number }; dimensions: Record<string, string | number> };

async function graphql(query: string) {
	const body = await cloudflare("/graphql", env("CLOUDFLARE_OBSERVABILITY_TOKEN"), {
		method: "POST",
		body: JSON.stringify({ query: `{ viewer ${query} }` }),
	});
	return body.data.viewer;
}

// Throws when any grouped query in `scope` returned LIMIT rows, since its counts would be partial.
function complete<T extends Record<string, unknown>>(scope: T): T {
	for (const [name, rows] of Object.entries(scope)) {
		if (Array.isArray(rows) && rows.length >= LIMIT) {
			throw new Error(`${name} returned ${rows.length} rows, the ${LIMIT}-row limit; the report would be incomplete`);
		}
	}
	return scope;
}

const endArg = process.argv[2];
if (endArg && !/^\d{4}-\d{2}-\d{2}$/.test(endArg)) throw new Error(`end must be YYYY-MM-DD, got ${endArg}`);
const end = new Date(`${endArg ?? new Date().toISOString().slice(0, 10)}T00:00:00Z`);
const start = new Date(end.getTime() - DAYS * 86_400_000);
const day = (d: Date) => d.toISOString().slice(0, 10);
const range = `datetime_geq: "${start.toISOString()}", datetime_lt: "${end.toISOString()}"`;

const bots = `[${BOTS.map((bot) => `{ userAgent_like: "%${bot}%" }`).join(", ")}]`;

// One adaptive-groups query per bot, by host and status, plus the paths and Markdown responses.
// Adaptive groups are sampled, more so for older windows, so each query asks for its sample interval;
// without it, the API also serves a coarser table that drops rare rows like `/.well-known/search`.
const zone = complete(
	(
		await graphql(`{ zones(filter: { zoneTag: "${ZONE}" }) {
	${BOTS.map(
		(
			bot,
			i,
		) => `bot${i}: httpRequestsAdaptiveGroups(limit: ${LIMIT}, filter: { ${range}, userAgent_like: "%${bot}%" }) {
		count avg { sampleInterval } dimensions { clientRequestHTTPHost edgeResponseStatus }
	}`,
	).join("\n")}
	paths: httpRequestsAdaptiveGroups(limit: ${LIMIT}, filter: { ${range}, clientRequestHTTPHost: "moq.dev", clientRequestPath_in: ${JSON.stringify(PATHS)} }) {
		count avg { sampleInterval } dimensions { clientRequestPath edgeResponseStatus }
	}
	blocked: httpRequestsAdaptiveGroups(limit: ${LIMIT}, filter: { ${range}, securityAction_neq: "unknown", OR: ${bots} }) {
		count avg { sampleInterval } dimensions { clientRequestHTTPHost clientRequestPath securityAction securitySource userAgent }
	}
	search: httpRequestsAdaptiveGroups(limit: ${LIMIT}, filter: { ${range}, clientRequestPath: "/.well-known/search" }) {
		count avg { sampleInterval } dimensions { clientRequestHTTPHost edgeResponseStatus userAgent }
	}
	markdown: httpRequestsAdaptiveGroups(limit: ${LIMIT}, filter: { ${range}, clientRequestHTTPHost: "moq.dev", edgeResponseContentTypeName: "md" }) {
		count avg { sampleInterval }
	}
} }`)
	).zones[0],
);

const sum = (groups: Group[], keep: (g: Group) => boolean = () => true) =>
	groups.filter(keep).reduce((n, g) => n + g.count, 0);
const fmt = (n: number) => n.toLocaleString("en-US");
// A peer-controlled value (path, user agent) as a code span in a table cell: a `|` would split the
// cell and a backtick would end the span.
const code = (v: string | number) => `\`${String(v).replaceAll("`", "'").replaceAll("|", "\\|")}\``;

const sampled = Math.max(
	1,
	...Object.values(zone).flatMap((groups) => (groups as Group[]).map((g) => g.avg.sampleInterval)),
);
const out: string[] = [`# Agent traffic, ${day(start)} to ${day(end)} (UTC, end exclusive)`, ""];
// Each group reports its average interval, so a group mixing sampled and unsampled traffic understates it.
out.push(
	`Sampled: the largest group average is 1 in ${Math.round(sampled)} requests, so counts are estimates and rare events can be missing.`,
	"",
);

out.push("## Requests per bot", "");
out.push(`| Bot | Zone | ${HOSTS.join(" | ")} |`, `| --- | ---: | ${HOSTS.map(() => "---:").join(" | ")} |`);
BOTS.forEach((bot, i) => {
	const groups: Group[] = zone[`bot${i}`];
	const hosts = HOSTS.map((h) => fmt(sum(groups, (g) => g.dimensions.clientRequestHTTPHost === h)));
	out.push(`| ${bot} | ${fmt(sum(groups))} | ${hosts.join(" | ")} |`);
});

// 404s are mostly stale links and probes; any other error is worth a look.
out.push("", "## Bot errors other than 404", "");
const errors: string[] = [];
BOTS.forEach((bot, i) => {
	const groups: Group[] = zone[`bot${i}`];
	for (const { count, dimensions: d } of groups) {
		const status = Number(d.edgeResponseStatus);
		if (status < 400 || status === 404) continue;
		errors.push(`| ${bot} | ${d.clientRequestHTTPHost} | ${status} | ${fmt(count)} |`);
	}
});
if (errors.length) out.push("| Bot | Host | Status | Requests |", "| --- | --- | ---: | ---: |", ...errors.sort());
else out.push("None.");

// A block on a real page is a finding; scanners spoofing a bot's user agent to probe paths like
// /wp-config.php are not.
out.push("", "## Security actions on bot user agents", "");
const blocked: Group[] = zone.blocked;
if (blocked.length) {
	out.push("| Host | Path | Action | Source | User agent | Requests |", "| --- | --- | --- | --- | --- | ---: |");
	for (const { count, dimensions: d } of blocked.sort((a, b) => b.count - a.count)) {
		const bot = BOTS.find((b) => String(d.userAgent).includes(b));
		out.push(
			`| ${d.clientRequestHTTPHost} | ${code(d.clientRequestPath)} | ${d.securityAction} | ${d.securitySource} | ${bot} | ${fmt(count)} |`,
		);
	}
} else {
	out.push("None.");
}

out.push("", "## moq.dev paths", "", "| Path | Status | Requests |", "| --- | ---: | ---: |");
const paths: Group[] = zone.paths;
paths.sort(
	(a, b) =>
		PATHS.indexOf(String(a.dimensions.clientRequestPath)) - PATHS.indexOf(String(b.dimensions.clientRequestPath)) ||
		Number(a.dimensions.edgeResponseStatus) - Number(b.dimensions.edgeResponseStatus),
);
for (const { count, dimensions: d } of paths) {
	out.push(`| \`${d.clientRequestPath}\` | ${d.edgeResponseStatus} | ${fmt(count)} |`);
}
// Who asks for Cloudflare Search for Agents: an answer engine here, not a readiness scanner or
// curl, is the signal to reconsider it.
out.push("", "## `/.well-known/search` by user agent", "");
const search: Group[] = zone.search;
if (search.length) {
	out.push("| Host | Status | User agent | Requests |", "| --- | ---: | --- | ---: |");
	for (const { count, dimensions: d } of search.sort((a, b) => b.count - a.count)) {
		out.push(`| ${d.clientRequestHTTPHost} | ${d.edgeResponseStatus} | ${code(d.userAgent)} | ${fmt(count)} |`);
	}
} else {
	out.push("None.");
}

// Cloudflare names `text/markdown` "md", as doc.moq.dev's Markdown responses show.
const markdown: Group[] = zone.markdown;
out.push("", `Markdown (\`text/markdown\`) responses: ${fmt(sum(markdown))}`);

// The Worker runs on Workers Paid, so the daily count is a cost signal rather than a cap.
const account = complete(
	(
		await graphql(`{ accounts(filter: { accountTag: "${ACCOUNT}" }) {
	workersInvocationsAdaptive(limit: ${LIMIT}, filter: { scriptName: "${WORKER}", date_geq: "${day(start)}", date_lt: "${day(end)}" }, orderBy: [date_ASC]) {
		sum { requests } dimensions { date }
	}
} }`)
	).accounts[0],
);
out.push("", `## ${WORKER} Worker requests per day`, "", "| Date | Requests |", "| --- | ---: |");
for (const { sum, dimensions } of account.workersInvocationsAdaptive) {
	out.push(`| ${dimensions.date} | ${fmt(sum.requests)} |`);
}

// The zone's cache flags read back as a list of `{ feature, value }` entries; an unset flag has none.
const flags = (await cloudflare(`/zones/${ZONE}/flags/products/cache/changes`, env("CLOUDFLARE_ADMIN_TOKEN"))).result;
if (!Array.isArray(flags)) throw new Error(`unexpected cache flags: ${JSON.stringify(flags)}`);
const hints = flags.filter((f) => f?.feature === "crawlhints_enabled");
if (hints.length > 1 || hints.some((f) => typeof f.value !== "boolean"))
	throw new Error(`unexpected Crawler Hints flag: ${JSON.stringify(hints)}`);
const crawlerHints: boolean = hints[0]?.value ?? false;
out.push("", `Crawler Hints: ${crawlerHints ? "on" : "off"}`);

console.log(out.join("\n"));
