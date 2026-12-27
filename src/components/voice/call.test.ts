import { describe, expect, test } from "bun:test";
import { Duration, Wall } from "@moq/clock";
import { align, CallLog, Timeline } from "./call";

// Millisecond ticks, so media times read as written.
const arrival = (capture: number, arrive: number) => ({
	version: 2,
	type: "arrival",
	timescale: 1000,
	media_ticks: capture,
	arrival_ns: arrive * 1e6,
});

const publish = (track: string, start: number, end: number, at: number) => ({
	version: 2,
	type: "publish",
	track,
	timescale: 1000,
	start_ticks: start,
	end_ticks: end,
	at_ns: at * 1e6,
});

// The agent's clock is 1000 ms ahead of ours, with 10 ms of transit each way.
function synced(): CallLog {
	const log = new CallLog();
	log.agent(arrival(0, 1010));
	log.agent(publish("bot-audio", 0, 5000, 1100));
	log.received(0, 110, false);
	return log;
}

describe("clock", () => {
	test("places the agent's clock from the fastest transit each way", () => {
		const log = synced();
		expect(log.offset).toBe(1000);
		expect(log.error).toBe(10);
	});
});

describe("clock", () => {
	// The first downlink sample is 90 ms slow, so the estimate starts 45 ms off (error 55).
	function slow(): CallLog {
		const log = new CallLog();
		log.agent(arrival(0, 1010));
		log.agent(publish("bot-audio", 0, 1000, 1100));
		log.received(0, 200, false);
		expect(log.offset).toBe(955);
		return log;
	}

	test("a faster frame refines the estimate when its record comes first", () => {
		const log = slow();
		log.agent(publish("bot-audio", 1000, 2000, 1200));
		log.received(1000, 210, false);
		expect(log.offset).toBe(1000);
		expect(log.error).toBe(10);
	});

	test("a faster frame refines the estimate when it beats its record", () => {
		const log = slow();
		log.received(1000, 210, false);
		log.agent(publish("bot-audio", 1000, 2000, 1200));
		expect(log.offset).toBe(1000);
	});

	test("a replayed publish is not a second, overlapping one", () => {
		const log = slow();
		log.agent(publish("bot-audio", 1000, 2000, 1200));
		// A reconnect restates the window.
		log.agent(publish("bot-audio", 1000, 2000, 1200));
		log.received(1000, 210, false);
		expect(log.offset).toBe(1000);
		expect(log.error).toBe(10);
	});

	test("a frame either of two overlapping publishes could have sent leaves the estimate alone", () => {
		const log = slow();
		// The barge-in's publish was sent at 215 local, after this frame arrived, but the loose estimate
		// can't rule it out. Measuring transit from it would claim 1007.5 ± 2.5, excluding the truth.
		log.agent(publish("bot-audio-1", 500, 1500, 1215));
		log.received(600, 210, false);
		expect(log.offset).toBe(955);
		expect(log.error).toBe(55);
	});
});

describe("publish", () => {
	test("a barge-in's track claims the frames that beat its record", () => {
		const log = synced();
		// The new track resumes at media 2000. One frame of the old track arrived before it was sent,
		// and one of the new track arrived before its record did.
		log.received(2020, 2500, false);
		log.received(2000, 3050, false);
		log.agent(publish("bot-audio-1", 2000, 3000, 4000));

		const [old, claimed] = [log.reply.find((f) => f.media === 2020), log.reply.find((f) => f.media === 2000)];
		expect(old?.track).toBe("bot-audio");
		expect(claimed?.track).toBe("bot-audio-1");
		expect(claimed?.published).toBe(4000);
	});

	test("a claimed frame sheds the retired track's discard", () => {
		const log = synced();
		log.received(2020, 2500, false);
		log.received(2000, 3050, false);
		log.agent({
			version: 2,
			type: "retire",
			track: "bot-audio",
			timescale: 1000,
			unplayed_ticks: 3000,
			at_ns: 3900 * 1e6,
		});
		log.agent(publish("bot-audio-1", 2000, 3000, 4000));

		const [old, claimed] = [log.reply.find((f) => f.media === 2020), log.reply.find((f) => f.media === 2000)];
		expect(old?.discarded).toBe(true);
		expect(claimed?.track).toBe("bot-audio-1");
		expect(claimed?.discarded).toBeFalsy();
		expect(claimed?.played).toBeFalsy();
	});

	test("a frame of a track retired before it arrived never plays", () => {
		const log = synced();
		log.agent({
			version: 2,
			type: "retire",
			track: "bot-audio",
			timescale: 1000,
			unplayed_ticks: 3000,
			at_ns: 3900 * 1e6,
		});
		log.received(3000, 3000, false);

		const late = log.reply.find((f) => f.media === 3000);
		expect(late?.track).toBe("bot-audio");
		expect(late?.discarded).toBe(true);
	});

	test("a frame of a track retired before any reply arrived never plays", () => {
		const log = new CallLog();
		log.agent(arrival(0, 1010));
		log.agent(publish("bot-audio", 0, 5000, 1100));
		log.agent({
			version: 2,
			type: "retire",
			track: "bot-audio",
			timescale: 1000,
			unplayed_ticks: 5000,
			at_ns: 1200 * 1e6,
		});
		log.received(0, 300, false);

		const frame = log.reply.find((f) => f.media === 0);
		expect(frame?.discarded).toBe(true);
	});

	test("an older publish still holds media past a newer, shorter one", () => {
		const log = synced();
		log.agent(publish("bot-audio-1", 2000, 3000, 4000));
		log.received(4500, 4100, false);

		expect(log.reply.find((f) => f.media === 4500)?.track).toBe("bot-audio");
	});
});

const word = (speaker: string, text: string, start: number, end: number, track = "mic") => ({
	version: 2,
	type: "word",
	speaker,
	track,
	text,
	timescale: 1000,
	start_ticks: start,
	end_ticks: end,
});

describe("sent", () => {
	test("marks a frame that reached the agent after a later one", () => {
		const log = new CallLog();
		log.agent(arrival(0, 1010));
		log.agent(arrival(40, 1050));
		// Retransmitted: captured before the frame that beat it.
		log.agent(arrival(20, 1200));

		expect(log.sent({ text: "hi", start: 0, end: 60 })).toEqual(["delivered", "reordered", "delivered"]);
	});

	test("a frame the agent has not heard yet is in flight", () => {
		const log = new CallLog();
		log.agent(arrival(0, 1010));
		log.agent(arrival(40, 1050));

		expect(log.sent({ text: "hi", start: 0, end: 60 })).toEqual(["delivered", "flight", "delivered"]);
	});

	test("a frame that ends where a slot falls does not hold it", () => {
		const log = new CallLog();
		log.agent(arrival(0, 1010));
		log.agent(arrival(40, 1050));

		// The slots fall at 20 and 40: the missing frame and the one at 40.
		expect(log.sent({ text: "hi", start: 10, end: 50 })).toEqual(["flight", "delivered"]);
	});
});

describe("decoder stats", () => {
	const sample = (frames: number, media: number, late = 0) => ({
		frames,
		late,
		skips: 0,
		stalls: 0,
		underruns: 0,
		arrival: { timestamp: Duration.millis(media), wall: Wall.unixMillis(performance.timeOrigin + 110) },
	});

	test("measures the newest frame on the page clock only once across counter updates", () => {
		const log = new CallLog();
		log.agent(arrival(0, 1010));
		log.agent(publish("track", 0, 5000, 1100));
		log.audioStats(sample(3, 40));
		log.audioStats({ ...sample(3, 40), stalls: 1, underruns: 1, skips: 2 });
		expect(log.reply).toHaveLength(1);
		expect(log.reply[0].media).toBe(40);
		expect(log.offset).toBeCloseTo(1000);
		expect(log.audio).toMatchObject({ stalls: 1, underruns: 1, skips: 2 });
	});

	test("uses playback and buffered ranges between samples, freezing the old track on interruption", () => {
		const log = new CallLog();
		const original = { text: "hi", start: 0, end: 80, track: "old" };
		log.agent(publish("old", 0, 80, 1100));
		log.buffer([{ start: 0, end: 60 }]);
		log.audioStats(sample(3, 40));
		expect(log.heard(original)).toEqual(["buffered", "buffered", "buffered", "flight"]);
		log.playhead(40);
		log.agent({ version: 2, type: "retire", track: "old" });
		log.buffer([{ start: 40, end: 80 }]);
		const replacement = { text: "bye", start: 40, end: 80, track: "new" };
		expect(log.heard(replacement)).toEqual(["buffered", "buffered"]);
		log.playhead(80);
		log.agent({ version: 2, type: "retire", track: "old" });
		expect(log.heard(original)).toEqual(["delivered", "delivered", "interrupted", "interrupted"]);
		expect(log.heard(replacement)).toEqual(["delivered", "delivered"]);
	});

	test("attributes late audio only when the newest frame is known to be late", () => {
		const log = new CallLog();
		log.playhead(100);
		log.audioStats(sample(1, 0, 1));
		log.audioStats(sample(3, 40, 2));
		log.audioStats(sample(5, 80, 4));
		log.playhead(120);
		expect(log.heard({ text: "hi", start: 0, end: 100 })).toEqual([
			"lost",
			"delivered",
			"delivered",
			"delivered",
			"lost",
		]);
	});
});

describe("heard", () => {
	test("buffered ahead of the playhead, delivered once played", () => {
		const log = synced();
		log.received(20, 120, false);
		log.buffer([{ start: 40, end: 80 }]);
		log.playhead(20);

		expect(log.heard({ text: "hi", start: 0, end: 100, track: "bot-audio" })).toEqual([
			"delivered",
			"buffered",
			"buffered",
			"buffered",
			"flight",
		]);
	});

	test("the frame the playhead anchors on is still buffered", () => {
		const log = synced();
		log.playhead(0);
		expect(log.heard({ text: "hi", start: 0, end: 20, track: "bot-audio" })).toEqual(["buffered"]);
	});

	test("a word with a span no word has gets no underline", () => {
		const log = synced();
		for (const end of [Number.POSITIVE_INFINITY, Number.NaN, 3_600_000, -20]) {
			expect(log.heard({ text: "hi", start: 0, end, track: "bot-audio" })).toEqual([]);
			expect(log.sent({ text: "hi", start: 0, end })).toEqual([]);
		}
	});

	test("a retired track's word is interrupted, arrived or not", () => {
		const log = synced();
		log.received(20, 120, false);
		log.agent({
			version: 2,
			type: "retire",
			track: "bot-audio",
			timescale: 1000,
			unplayed_ticks: 5000,
			at_ns: 1200 * 1e6,
		});

		expect(log.heard({ text: "hi", start: 20, end: 60, track: "bot-audio" })).toEqual(["interrupted", "interrupted"]);
	});

	test("ignores another track's frame at the same media time", () => {
		const log = synced();
		log.received(2000, 2500, false);
		log.agent(publish("bot-audio-1", 2000, 3000, 4000));

		expect(log.heard({ text: "hi", start: 2000, end: 2020, track: "bot-audio-1" })).toEqual(["flight"]);
	});

	test("a late frame is lost only behind the playhead", () => {
		const log = synced();
		log.agent(publish("bot-audio", 5000, 7000, 1450));
		log.received(5000, 1500, false);
		log.playhead(5020);
		// Playback ran dry at 5020, so the frame after it still plays however late; the one before it can't.
		log.playhead(undefined);
		log.received(5020, 2500, true);
		log.received(4980, 2500, true);
		log.playhead(5040);

		expect(log.heard({ text: "hi", start: 5020, end: 5040, track: "bot-audio" })).toEqual(["delivered"]);
		expect(log.heard({ text: "hi", start: 4980, end: 5000 })).toEqual(["lost"]);
	});
});

describe("pending", () => {
	const word = (type: string, text: string, start: number, end: number, at = 0) => ({
		version: 2,
		type,
		speaker: "user",
		timescale: 1000,
		text,
		start_ticks: start,
		end_ticks: end,
		at_ns: at * 1e6,
	});

	// Your mic from 1000, the agent hearing each frame 10 ms after it was captured, up to 1200.
	function talking(): CallLog {
		const log = new CallLog();
		for (let capture = 1000; capture < 1200; capture += 20) log.agent(arrival(capture, capture + 10));
		return log;
	}

	test("runs from your first packet to now, delivered then in flight", () => {
		const packets = talking().pending(1300);
		expect(packets?.length).toBe(15);
		expect(packets?.slice(0, 10).every((p) => p === "delivered")).toBe(true);
		expect(packets?.slice(10).every((p) => p === "flight")).toBe(true);
	});

	test("keeps showing the end of a long quiet stretch", () => {
		const packets = talking().pending(31_000.1);
		expect(packets?.length).toBe(499);
		expect(packets?.every((p) => p === "flight")).toBe(true);
	});

	test("gives way to words, interim or final", () => {
		const log = talking();
		log.agent(word("interim", "hel", 1000, 1100, 1));
		expect(log.pending(1300)?.length).toBe(10);
		log.agent(word("word", "hello", 1000, 1160));
		expect(log.interims).toEqual([]);
		expect(log.pending(1300)?.length).toBe(7);
	});

	test("a newer interim result replaces the last one", () => {
		const log = talking();
		log.agent(word("interim", "hel", 1000, 1100, 1));
		log.agent(word("interim", "hello", 1000, 1150, 2));
		expect(log.interims.map((w) => w.text)).toEqual(["hello"]);
	});

	test("hides while the reply plays, and starts over when it stops", () => {
		const log = talking();
		log.agent(word("word", "hello", 1000, 1160));
		log.replying(true, 1500);
		expect(log.pending(2000)).toBeUndefined();
		log.replying(false, 3000);
		expect(log.pending(3200)?.length).toBe(10);
	});
});

describe("align", () => {
	test("matches across case and punctuation, and skips words either side left out", () => {
		const log = new CallLog();
		for (const [i, text] of ["hello", "there", "how", "are", "you"].entries()) {
			log.agent(word("user", text, i * 100, i * 100 + 80));
		}
		// The transcript has "um", which was never timed; `voice.json` has "there", which the transcript lost.
		const matched = align(["Hello,", "um", "how", "are", "you?"], log.userWords);

		expect(matched.map((w) => w?.text)).toEqual(["hello", undefined, "how", "are", "you"]);
	});

	test("meets up again past a longer stretch only on two words in a row", () => {
		const log = new CallLog();
		for (const [i, text] of ["one", "two", "three", "four", "the", "dog", "hello", "world"].entries()) {
			log.agent(word("user", text, i * 100, i * 100 + 80));
		}
		const matched = align(["the", "cat", "hello", "world"], log.userWords);

		expect(matched.map((w) => w?.text)).toEqual([undefined, undefined, "hello", "world"]);
	});

	test("a restated window does not repeat a word", () => {
		const log = new CallLog();
		log.agent(word("user", "hello", 0, 80));
		log.agent(word("user", "hello", 0, 80));

		expect(log.userWords).toHaveLength(1);
	});
});

describe("timeline", () => {
	const applied = (timeline: Timeline, records: [number, ReturnType<typeof arrival>][]) =>
		records.filter(([index, record]) => timeline.accept(index, record)).map(([index]) => index);

	test("a restated window applies each record once", () => {
		const timeline = new Timeline();
		expect(
			applied(timeline, [
				[0, arrival(0, 10)],
				[1, arrival(20, 30)],
			]),
		).toEqual([0, 1]);
		expect(
			applied(timeline, [
				[0, arrival(0, 10)],
				[1, arrival(20, 30)],
				[2, arrival(40, 50)],
			]),
		).toEqual([2]);
	});

	test("a restarted producer counting from 0 is applied, not skipped", () => {
		const timeline = new Timeline();
		applied(timeline, [
			[0, arrival(0, 10)],
			[1, arrival(20, 30)],
			[2, arrival(40, 50)],
		]);
		// The new producer's records, then its window restated after a reconnect.
		expect(
			applied(timeline, [
				[0, arrival(60, 70)],
				[1, arrival(80, 90)],
			]),
		).toEqual([0, 1]);
		expect(
			applied(timeline, [
				[0, arrival(60, 70)],
				[1, arrival(80, 90)],
				[2, arrival(100, 110)],
			]),
		).toEqual([2]);
	});
});
