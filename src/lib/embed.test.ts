import { expect, test } from "bun:test";
import { player, snippet, watchEmbed, watchUrl } from "./embed";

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
