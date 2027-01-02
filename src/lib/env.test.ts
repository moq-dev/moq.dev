import { expect, test } from "bun:test";
import { resolve } from "node:path";
import type { Mode } from "./robots";

const ROOT = resolve(import.meta.dir, "../..");

const EXPECTED_URLS: Record<Mode, Record<string, string>> = {
	live: {
		PUBLIC_RELAY_URL: "https://cdn.kixel.ai",
		PUBLIC_API_URL: "https://api.kixel.ai",
		PUBLIC_PUBLISH_URL: "https://moq.pub",
		PUBLIC_WATCH_URL: "https://moq.watch",
		PUBLIC_KIXEL_URL: "https://kixel.ai",
		PUBLIC_VOICE_RELAY_URL: "https://cdn.kixel.ai",
	},
	staging: {
		PUBLIC_RELAY_URL: "https://cdn.kixel.wtf",
		PUBLIC_API_URL: "https://api.kixel.wtf",
		PUBLIC_PUBLISH_URL: "https://new.moq.pub",
		PUBLIC_WATCH_URL: "https://new.moq.watch",
		PUBLIC_KIXEL_URL: "https://kixel.wtf",
	},
};

const LIVE_ONLY_KEYS = ["PUBLIC_VOICE_RELAY_URL", "PUBLIC_VOICE_PROJECT", "PUBLIC_TURNSTILE_SITE_KEY"] as const;

const LIVE_ONLY_HOSTS = new Set(["cdn.kixel.ai", "api.kixel.ai", "kixel.ai", "moq.pub", "moq.watch"]);
const STAGING_ONLY_HOSTS = new Set(["cdn.kixel.wtf", "api.kixel.wtf", "kixel.wtf", "new.moq.pub", "new.moq.watch"]);

export function parseEnvFile(text: string): Record<string, string> {
	const values: Record<string, string> = {};
	for (const [index, raw] of text.split(/\r?\n/).entries()) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
		if (!match) throw new Error(`env line ${index + 1}: malformed entry ${JSON.stringify(raw)}`);
		const [, key, rawValue] = match;
		if (Object.hasOwn(values, key)) throw new Error(`env line ${index + 1}: duplicate key ${key}`);
		let value = rawValue.trim();
		if (value.startsWith('"') || value.startsWith("'")) {
			const quote = value[0];
			if (value.length < 2 || !value.endsWith(quote)) {
				throw new Error(`env line ${index + 1}: unclosed quote for ${key}`);
			}
			value = value.slice(1, -1);
		}
		if (!value) throw new Error(`env line ${index + 1}: empty value for ${key}`);
		values[key] = value;
	}
	return values;
}

export function validateEnv(mode: Mode, text: string): string[] {
	const errors: string[] = [];
	let values: Record<string, string>;
	try {
		values = parseEnvFile(text);
	} catch (error) {
		return [error instanceof Error ? error.message : String(error)];
	}

	const expectedUrls = EXPECTED_URLS[mode];
	const forbiddenHosts = mode === "live" ? STAGING_ONLY_HOSTS : LIVE_ONLY_HOSTS;

	for (const [key, expected] of Object.entries(expectedUrls)) {
		const actual = values[key];
		if (!actual) {
			errors.push(`${mode}: missing ${key}`);
			continue;
		}
		const parsed = URL.parse(actual);
		if (parsed?.protocol !== "https:" || parsed.origin !== actual) {
			errors.push(`${mode}: ${key} must be an HTTPS origin, got ${JSON.stringify(actual)}`);
			continue;
		}
		if (actual !== expected) {
			errors.push(`${mode}: ${key} = ${actual}, expected ${expected}`);
		}
	}

	for (const [key, value] of Object.entries(values)) {
		const parsed = URL.parse(value);
		if (parsed) {
			if (parsed.protocol !== "https:") {
				errors.push(`${mode}: ${key} must use https:, got ${value}`);
			}
			if (forbiddenHosts.has(parsed.hostname)) {
				errors.push(`${mode}: ${key} uses ${mode === "live" ? "staging" : "live"} host ${parsed.hostname}`);
			}
		}
		if (key.endsWith("_URL") && !parsed) {
			errors.push(`${mode}: ${key} is not a valid URL: ${JSON.stringify(value)}`);
		}
	}

	if (mode === "live") {
		for (const key of LIVE_ONLY_KEYS) {
			if (!values[key]) errors.push(`live: missing ${key}`);
		}
	} else {
		for (const key of LIVE_ONLY_KEYS) {
			if (Object.hasOwn(values, key)) {
				errors.push(`staging: unexpected live-only key ${key}`);
			}
		}
	}

	return errors;
}

test(".env.live and .env.staging declare valid, isolated HTTPS origins for each mode", async () => {
	const liveText = await Bun.file(resolve(ROOT, ".env.live")).text();
	const stagingText = await Bun.file(resolve(ROOT, ".env.staging")).text();
	expect(validateEnv("live", liveText)).toEqual([]);
	expect(validateEnv("staging", stagingText)).toEqual([]);

	const live = parseEnvFile(liveText);
	const staging = parseEnvFile(stagingText);
	const referenced = new Set<string>();
	const glob = new Bun.Glob("src/**/*.{ts,tsx,astro}");
	for await (const file of glob.scan({ cwd: ROOT })) {
		if (file.endsWith(".test.ts")) continue;
		const source = await Bun.file(resolve(ROOT, file)).text();
		for (const [, key] of source.matchAll(/import\.meta\.env\.(PUBLIC_[A-Z0-9_]+)/g)) {
			referenced.add(key);
		}
	}
	expect(referenced.size).toBeGreaterThan(0);
	for (const key of referenced) {
		expect(Object.hasOwn(live, key), `.env.live is missing ${key}`).toBe(true);
		if (!(LIVE_ONLY_KEYS as readonly string[]).includes(key)) {
			expect(Object.hasOwn(staging, key), `.env.staging is missing ${key}`).toBe(true);
		}
	}
});

test("env validator rejects malformed files, non-HTTPS URLs, and cross-mode origins", async () => {
	const liveText = await Bun.file(resolve(ROOT, ".env.live")).text();
	const stagingText = await Bun.file(resolve(ROOT, ".env.staging")).text();

	expect(validateEnv("live", `${liveText}\nBAD LINE`)).not.toEqual([]);
	expect(validateEnv("live", `${liveText}\nPUBLIC_KIXEL_URL="https://kixel.ai"`)).not.toEqual([]);
	expect(validateEnv("live", liveText.replace("https://kixel.ai", "http://kixel.ai"))).not.toEqual([]);
	expect(validateEnv("live", liveText.replace("https://kixel.ai", "https://kixel.wtf"))).not.toEqual([]);
	expect(validateEnv("staging", stagingText.replace("https://kixel.wtf", "https://kixel.ai"))).not.toEqual([]);
	expect(validateEnv("staging", stagingText.replace("https://new.moq.pub", "https://moq.pub"))).not.toEqual([]);
	expect(validateEnv("staging", `${stagingText}\nPUBLIC_VOICE_PROJECT="oops"`)).not.toEqual([]);
	expect(validateEnv("live", liveText.replace(/PUBLIC_TURNSTILE_SITE_KEY=.*/, ""))).not.toEqual([]);
});
