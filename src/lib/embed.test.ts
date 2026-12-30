import { expect, test } from "bun:test";
import { fromHtml } from "hast-util-from-html";
import { player, snippet, watchEmbed, watchUrl } from "./embed";

function checkSnippet(src: string) {
	const { children } = fromHtml(snippet(src, player), { fragment: true });
	expect(children, src).toHaveLength(1);
	const [frame] = children;
	if (frame.type !== "element") throw new Error("Expected an iframe");
	expect(frame.tagName).toBe("iframe");
	expect(frame.properties, src).toEqual({ src, ...player });
	expect(frame.children).toEqual([]);
}

test("watch needs both a project and a name", () => {
	for (const search of ["", "?name=stream", "?project=demo", "?project=&name=stream", "?project=demo&name="]) {
		expect(watchEmbed(search)).toBeUndefined();
	}
});

test("the hosted player keeps nested names and forwards only viewer parameters", () => {
	const params = {
		project: "a/b",
		name: "room one/100%?#",
		relay: "https://relay.example/a?b=c&d=e",
		jwt: "a+b/c=",
		source: "camera",
	};
	const embed = watchEmbed(new URLSearchParams(params).toString());
	expect(embed?.name).toBe("room one/100%?#");
	if (!embed) throw new Error("Expected a watch embed");
	const url = new URL(embed.src);
	expect(url.origin).toBe(new URL(watchUrl).origin);
	expect(url.pathname).toBe("/a%2Fb/room%20one/100%25%3F%23");
	expect([...url.searchParams]).toEqual([
		["relay", params.relay],
		["jwt", params.jwt],
	]);
	expect(snippet(url.href, player)).toContain("&amp;jwt=a%2Bb%2Fc%3D");
});

test("watch and snippets round-trip seeded reserved and Unicode input", () => {
	let seed = 0x5eed_ebed;
	const choose = <T>(items: readonly T[]) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return items[Math.floor((seed / 2 ** 32) * items.length)];
	};
	const alphabet = [...`abXYZ 09.%?#\\<>&'"é🚀`, "&quot;", "%2e"];
	const segment = () => {
		const text = Array.from({ length: choose([1, 2, 3, 4, 5, 6]) }, () => choose(alphabet)).join("");
		return text === "." || text === ".." ? `x${text}` : text;
	};

	for (let round = 0; round < 150; round++) {
		const project = Array.from({ length: choose([1, 2, 3]) }, segment).join("/");
		const path = Array.from({ length: choose([1, 2, 3]) }, segment);
		const name = path.join("/");
		const viewer = {
			relay: choose(["", "https://relay.example/a?b=c&d=e", "r/#?%"]),
			cloudflare: choose(["", "test", "edge/#?%"]),
			jwt: choose(["", "a+b/c=", `token<&>'${round}`]),
		};
		const search = new URLSearchParams({ project, name, ...viewer, ignored: "source" }).toString();
		const embed = watchEmbed(search);
		if (!embed) throw new Error(`Expected a watch embed for ${search}`);
		const parsed = new URL(embed.src);
		expect(embed.name).toBe(name);
		expect(parsed.origin).toBe(new URL(watchUrl).origin);
		expect(parsed.pathname.slice(1).split("/").map(decodeURIComponent)).toEqual([project, ...path]);
		expect([...parsed.searchParams]).toEqual(Object.entries(viewer).filter(([, value]) => value));
		expect(parsed.hash).toBe("");
		checkSnippet(embed.src);
		// Also exercise raw delimiters before the URL encoder can hide them.
		checkSnippet(`${project}/${name}" title="<&quot;>'`);

		const invalid = choose(["", ".", ".."]);
		for (const key of ["project", "name"]) {
			const params = new URLSearchParams(search);
			params.set(key, [segment(), invalid, segment()].join("/"));
			expect(watchEmbed(params.toString()), params.toString()).toBeUndefined();
		}
	}
});

test("watch rejects unsafe project and broadcast path segments", () => {
	for (const search of [
		"?project=.&name=stream",
		"?project=..&name=stream",
		"?project=/demo&name=stream",
		"?project=demo/&name=stream",
		"?project=demo&name=stream//nested",
		"?project=demo&name=.",
		"?project=demo&name=..",
		"?project=demo&name=/stream",
	]) {
		expect(watchEmbed(search)).toBeUndefined();
	}
});

test("watch omits empty viewer parameters", () => {
	const embed = watchEmbed("?project=demo&name=stream&jwt=&relay=&cloudflare=");
	expect(embed && [...new URL(embed.src).searchParams]).toEqual([]);
});

test("Cloudflare relay labels are passed to the player", () => {
	expect(watchEmbed("?project=demo&name=bbb.hang&cloudflare=test")?.src).toBe(
		new URL("/demo/bbb.hang?cloudflare=test", watchUrl).href,
	);
});
