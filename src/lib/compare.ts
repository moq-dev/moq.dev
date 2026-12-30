// Structured protocol comparison between moq-lite (07/08), kixel-net (kixel-00), and IETF moq-transport (drafts 18-23).
// Rendered on /compare (and exported to /compare.md) with client-side filtering derived mechanically from cell status.

export type Support = "native" | "partial" | "extension" | "split" | "omitted";

export interface Cell {
	status: Support;
	/** Short status label shown in the cell pill and Markdown export. */
	label: string;
	/** Concise version or wire-level qualifier; inline `code` wrapped in backticks. */
	note?: string;
}

export interface Feature {
	id: string;
	name: string;
	/** Concise explanation of how the protocols differ; inline `code` wrapped in backticks. */
	summary: string;
	lite: Cell;
	kixel: Cell;
	ietf: Cell;
}

export interface Section {
	id: string;
	title: string;
	blurb: string;
	features: Feature[];
}

export type FilterId = "all" | "moq-only" | "kixel-only" | "ietf-only" | "lite-split";

export interface FilterDef {
	id: FilterId;
	label: string;
}

export interface ProtocolCard {
	id: "lite" | "kixel" | "ietf";
	name: string;
	version: string;
	role: string;
	body: string;
	specLabel: string;
	specHref: string;
	extraLabel?: string;
	extraHref?: string;
}

export const PROTOCOLS: ProtocolCard[] = [
	{
		id: "lite",
		name: "moq-lite",
		version: "07 shipped · 08 draft",
		role: "1:N live pub/sub",
		body: "Streamlined companion to IETF MoQ. Adds transport timestamps, publisher identities, in-band auth grants, and deterministic expiration. Version 08 moves relay routing out to kixel-net and re-splits SUBSCRIBE and FETCH.",
		specLabel: "draft-lcurley-moq-lite",
		specHref: "https://doc.moq.dev/draft/moq-lite",
		extraLabel: "Overview",
		extraHref: "https://doc.moq.dev/concept/moq-lite",
	},
	{
		id: "kixel",
		name: "kixel-net",
		version: "kixel-00 draft",
		role: "Link & mesh protocol",
		body: "Multiplexes MoQ (0x20), 1:1 byte-stream tunnels (0x10), 1:1 datagram flows (0x11), and N:1 anycast MoQ Push (0x30) over one connection, with timerless path-vector routing and six isolated prefix grants.",
		specLabel: "draft-lcurley-kixel",
		specHref: "https://doc.moq.dev/draft/kixel",
		extraLabel: "Routing",
		extraHref: "https://doc.moq.dev/concept/routing",
	},
	{
		id: "ietf",
		name: "moq-transport",
		version: "IETF drafts 18–23",
		role: "IETF pub/sub standard",
		body: "Official IETF working-group protocol. Covers multi-publisher namespaces, subgroups, sparse object IDs, typed properties, unsolicited PUBLISH, pause/resume, and range filters; relay meshes are out of scope.",
		specLabel: "draft-ietf-moq-transport",
		specHref: "https://datatracker.ietf.org/doc/draft-ietf-moq-transport/",
		extraLabel: "Interop notes",
		extraHref: "https://github.com/moq-dev/moq/blob/main/rs/moq-net/INTEROP.md",
	},
];

export const FILTERS: FilterDef[] = [
	{ id: "all", label: "All" },
	{ id: "moq-only", label: "moq-lite / kixel-net" },
	{ id: "kixel-only", label: "kixel-net only" },
	{ id: "ietf-only", label: "moq-transport only" },
	{ id: "lite-split", label: "07 → 08 changes" },
];

export const SECTIONS: Section[] = [
	{
		id: "services",
		title: "Services & communication patterns",
		blurb: "What traffic patterns the wire protocol carries natively on one connection.",
		features: [
			{
				id: "pull-pubsub",
				name: "1:N pull pub/sub",
				summary:
					"Subscribers pull named broadcasts and tracks on demand while relays cache and fan out groups. Core model shared across all three protocols.",
				lite: { status: "native", label: "Native", note: "Sole service" },
				kixel: { status: "native", label: "Native", note: "MoQ `0x20`–`0x2F`" },
				ietf: { status: "native", label: "Native", note: "Core protocol" },
			},
			{
				id: "tunnels",
				name: "1:1 routed byte-stream tunnels",
				summary:
					"`kixel-net` routes bidirectional raw byte streams with `DIAL`/`ACCEPT`/`REFUSE`, `Protocol`, `NO_CAPACITY` retry across tied acceptors, and end-to-end backpressure. Over plain MoQ, requires app-level `moq-socket` (+1 RTT, two tracks, replay state).",
				lite: { status: "omitted", label: "Omitted", note: "App-level `moq-socket`" },
				kixel: { status: "native", label: "Native", note: "Stream `0x10`" },
				ietf: { status: "omitted", label: "Omitted", note: "App-level `moq-socket`" },
			},
			{
				id: "datagram-flows",
				name: "1:1 routed datagram flows",
				summary:
					"`kixel-net` routes bidirectional unreliable datagram flows (`DIAL_DATAGRAM`, per-hop `Flow ID`, path-min `Max Datagram Size`, drop-oldest queues) across relays.",
				lite: { status: "omitted", label: "Omitted" },
				kixel: { status: "native", label: "Native", note: "Datagram `0x11`" },
				ietf: { status: "omitted", label: "Omitted" },
			},
			{
				id: "anycast-push",
				name: "N:1 anycast track push",
				summary:
					"`kixel-net` routes `PUBLISH` to one listener by prefix claim with zero route-table cost for publishers, no relay caching or fan-out, and listener-set priority/order/max-delay. `moq-transport`'s unsolicited `PUBLISH` is a pub/sub track offer without anycast listener routing or no-cache semantics.",
				lite: { status: "omitted", label: "Omitted", note: "Pull-only" },
				kixel: { status: "native", label: "Native", note: "MoQ Push `0x30`–`0x3F`" },
				ietf: { status: "partial", label: "Different", note: "Pub/sub `PUBLISH`" },
			},
			{
				id: "link-scheduling",
				name: "Cross-service link scheduling",
				summary:
					"`kixel-net` schedules all tunnels together as one default-priority track and all datagram flows as another beside MoQ tracks so bulk traffic cannot starve live media.",
				lite: { status: "omitted", label: "N/A", note: "Single service" },
				kixel: { status: "native", label: "Native", note: "Shared default slot" },
				ietf: { status: "omitted", label: "N/A", note: "Single service" },
			},
		],
	},
	{
		id: "session",
		title: "Session, framing & transport",
		blurb: "Connection setup, stream multiplexing, extensibility, and fallback bindings.",
		features: [
			{
				id: "first-flight",
				name: "0-RTT / non-blocking first flight",
				summary:
					"`moq-lite` and `kixel-net` send `SETUP` on unidirectional stream `0x1` and open other streams immediately without waiting (`kixel-net` holds at least 32 streams until grants decide). `moq-transport` d18+ uses uni `SETUP` (`0x2F00`), though extensions like `HIDDEN` and `SOLICIT` must wait for peer `SETUP`.",
				lite: { status: "native", label: "Native", note: "Uni `SETUP` `0x1`" },
				kixel: { status: "native", label: "Native", note: "Holds >=32 streams" },
				ietf: { status: "partial", label: "Partial", note: "Uni `0x2F00`; ext wait" },
			},
			{
				id: "transaction-addressing",
				name: "Transaction addressing",
				summary:
					"`moq-lite` and `kixel-net` identify transactions by their bidirectional stream alone (using `Subscribe ID`, `Flow ID`, or `Publish ID` only where uni streams or datagrams correlate). `moq-transport` d18+ uses per-request streams but still allocates even/odd `Request ID`s and `MAX_REQUEST_UPDATES`.",
				lite: { status: "native", label: "Stream-only", note: "No `Request ID`" },
				kixel: { status: "native", label: "Stream-only", note: "Per-service types" },
				ietf: { status: "partial", label: "Request IDs", note: "Even/odd + stream" },
			},
			{
				id: "unknown-streams",
				name: "Forward-compatible unknown stream types",
				summary:
					"`moq-lite` and `kixel-net` reset an unknown stream type alone with `NOT_SUPPORTED` (and drop unknown datagram contexts), keeping the session up. `moq-transport` closes the session with `PROTOCOL_VIOLATION` on unknown stream/message types or message parameters.",
				lite: { status: "native", label: "Native", note: "Resets stream only" },
				kixel: { status: "native", label: "Native", note: "Resets stream only" },
				ietf: { status: "omitted", label: "Session-fatal", note: "`PROTOCOL_VIOLATION`" },
			},
			{
				id: "qmux",
				name: "QMux over TCP/TLS & WebSocket",
				summary:
					"`moq-lite` and `kixel-net` natively specify `qmux-VV.*` bindings for WebSocket fallback and intra-DC TLS links (with datagrams on `qmux-01`+ and `RESET_STREAM_AT` on `qmux-02`). Core `moq-transport` covers QUIC and WebTransport/H3 only.",
				lite: { status: "native", label: "Native", note: "`qmux-VV.moq-lite-xx`" },
				kixel: { status: "native", label: "Native", note: "`qmux-VV.kixel-xx`" },
				ietf: { status: "omitted", label: "Omitted", note: "QUIC / H3 only" },
			},
			{
				id: "per-request-goaway",
				name: "Per-request `GOAWAY` & `REDIRECT`",
				summary:
					"`moq-transport` supports per-request `GOAWAY` (d22+) and `REDIRECT` (d23) in addition to session `GOAWAY`. `moq-lite` and `kixel-net` use session-level `GOAWAY` (URI + `Timeout`) that marks routes `Draining`.",
				lite: { status: "omitted", label: "Session only", note: "`Timeout` in `08`" },
				kixel: { status: "omitted", label: "Link only", note: "Drains routes" },
				ietf: { status: "native", label: "Native", note: "d22+ req · d23 redirect" },
			},
			{
				id: "probe",
				name: "Bandwidth estimation & active `PROBE`",
				summary:
					"`moq-lite` and `kixel-net` include a bidirectional `PROBE` stream (`0x4`) with `Report` (bitrate + RFC 9002 smoothed RTT) and `Increase` (cwnd-bounded padding).",
				lite: { status: "native", label: "Native", note: "Stream `0x4`" },
				kixel: { status: "native", label: "Native", note: "Link stream `0x4`" },
				ietf: { status: "omitted", label: "Omitted" },
			},
		],
	},
	{
		id: "data-model",
		title: "Data model, naming & payloads",
		blurb: "How broadcasts, tracks, groups, frames, timestamps, and properties are represented on the wire.",
		features: [
			{
				id: "namespace-format",
				name: "Broadcast / namespace format",
				summary:
					"`moq-lite` and `kixel-net` use UTF-8 `/`-delimited paths (at most 32 segments and 4,096 bytes, `\\` escapes only `/` and `\\`, no empty segments or control chars). `moq-transport` uses tuples of arbitrary opaque byte strings.",
				lite: { status: "native", label: "UTF-8 path", note: "`/`-delimited, <=32 segs" },
				kixel: { status: "native", label: "UTF-8 path", note: "Same as `moq-lite`" },
				ietf: { status: "partial", label: "Byte tuple", note: "Arbitrary binary fields" },
			},
			{
				id: "publisher-identity",
				name: "Publisher `Identity` & `Epoch`",
				summary:
					"Every claim carries an opaque UTF-8 `Identity` (<=256 B), `Minted` flag, and `Epoch` counter, letting relays distinguish byte-identical replicas (seamless failover) from restarted encoders (clean reset).",
				lite: { status: "native", label: "Native", note: "`07`+ claims & requests" },
				kixel: { status: "native", label: "Native", note: "Claims, requests & Push" },
				ietf: { status: "omitted", label: "Omitted", note: "Relays mint locally" },
			},
			{
				id: "multi-publisher",
				name: "Multi-publisher shared namespaces",
				summary:
					"`moq-transport` lets several publishers share a namespace and requires relays to fan `SUBSCRIBE` out to all of them. `moq-lite` and `kixel-net` enforce one deterministic winning route per `(path, Identity)`.",
				lite: { status: "omitted", label: "Single route", note: "Deterministic ranking" },
				kixel: { status: "omitted", label: "Single route", note: "Spread tied tunnels" },
				ietf: { status: "native", label: "Native", note: "Fan-out to all matches" },
			},
			{
				id: "timestamps",
				name: "Transport-level timestamps",
				summary:
					"`moq-lite` and `kixel-net` declare `Timescale` on tracks, key groups by frame 0's timestamp, carry per-frame `Timestamp Delta`, and close with explicit `GROUP_END_AT` (or `Timescale = 0` for scale-less). Core `moq-transport` uses sequential integer IDs.",
				lite: { status: "native", label: "Native", note: "`Timescale` + deltas" },
				kixel: { status: "native", label: "Native", note: "MoQ & MoQ Push" },
				ietf: { status: "extension", label: "Extension", note: "`moq-timestamp` / LOC" },
			},
			{
				id: "subgroups",
				name: "Subgroups (multiple streams per group)",
				summary:
					"`moq-transport` splits one group across parallel `Subgroup ID` streams (zero, explicit, or first Object ID) with `FIRST_OBJECT`. Intentionally omitted from `moq-lite` and `kixel-net` (1 group = 1 uni stream; use separate tracks for layers).",
				lite: { status: "omitted", label: "Omitted", note: "1 group = 1 stream" },
				kixel: { status: "omitted", label: "Omitted", note: "1 group = 1 stream" },
				ietf: { status: "native", label: "Native", note: "`Subgroup ID` streams" },
			},
			{
				id: "object-gaps",
				name: "Sparse `Object ID` gaps & status objects",
				summary:
					"`moq-transport` allows sparse `Object ID`s, `Prior Group/Object ID Gap` (`0x3C`/`0x3E`), and `END_OF_GROUP`/`END_OF_TRACK` status objects. `moq-lite` and `kixel-net` index frames densely from `Frame Start`.",
				lite: { status: "omitted", label: "Omitted", note: "Dense frame ordinals" },
				kixel: { status: "omitted", label: "Omitted", note: "Dense frame ordinals" },
				ietf: { status: "native", label: "Native", note: "Gaps + status objects" },
			},
			{
				id: "prev-caching",
				name: "Provable gap & cache linking (`Prev`)",
				summary:
					"`moq-lite-08` and `kixel-00` attach `Prev` (`First` / `Unknown` / `Group(Prev Key)`) to every group and `SUBSCRIBE_SKIP`, plus implicit `GROUP_END` vs explicit `GROUP_END_AT`, so caches mechanically prove empty spans without false positives.",
				lite: { status: "split", label: "07 → 08", note: "Added in `lite-08`" },
				kixel: { status: "native", label: "Native", note: "`lite-08` MoQ framing" },
				ietf: { status: "partial", label: "Partial", note: "Gap hints + `FETCH` marks" },
			},
			{
				id: "extensible-properties",
				name: "Track & per-object extensible properties",
				summary:
					"`moq-transport` carries typed delta-encoded KVP Track/Object Properties, `IMMUTABLE_PROPERTIES` (`0x0B`), Mandatory Track Properties (`0x4000`–`0x7FFF`), and `INCLUDE_PROPERTIES`. `moq-lite-08` and `kixel-00` forward them unread in an opaque `Ext` blob (0 bytes when absent).",
				lite: { status: "split", label: "07 → 08", note: "`08` opaque `Ext` blob" },
				kixel: { status: "partial", label: "Opaque Ext", note: "`Version` + raw props" },
				ietf: { status: "native", label: "Native", note: "Typed KVP + immutable" },
			},
			{
				id: "datagram-tracks",
				name: "Datagram tracks",
				summary:
					"`moq-lite` and `kixel-net` isolate datagram tracks in their own namespace (`0x9`/`0x29`), keyed solely by `Timestamp`, live-only, uncached, <=1,200 B, with `Max Delay` (`lite-08`). `moq-transport` shares one track namespace and `SUBSCRIBE` between streams and `OBJECT_DATAGRAM`.",
				lite: { status: "native", label: "Separate kind", note: "Stream `0x9`, <=1200 B" },
				kixel: { status: "native", label: "Separate kind", note: "`0x29` + `0x11` flows" },
				ietf: { status: "partial", label: "Shared track", note: "`OBJECT_DATAGRAM`" },
			},
			{
				id: "compression",
				name: "Per-group DEFLATE compression",
				summary:
					"One raw sync-flushed DEFLATE stream per group with per-frame `Inflated Size` and `WRONG_SIZE` reset; relays forward compressed bytes or inflate once for older peers. Needs an extension on `moq-transport`.",
				lite: { status: "native", label: "Native", note: "`Deflate` flag (`07`+)" },
				kixel: { status: "native", label: "Native", note: "MoQ only (not Push)" },
				ietf: { status: "extension", label: "Extension", note: "`draft-lcurley-moq-flate`" },
			},
			{
				id: "head-shedding",
				name: "Open-group head shedding & 32 MiB frame cap",
				summary:
					"`moq-lite-08` and `kixel-00` cap frame payloads at 32 MiB and explicitly allow shedding the oldest frames of an open group, serving from `Frame Start > 0`.",
				lite: { status: "split", label: "07 → 08", note: "Added in `lite-08`" },
				kixel: { status: "native", label: "Native", note: "MoQ & Push `Frame Start`" },
				ietf: { status: "omitted", label: "Omitted", note: "No spec frame cap" },
			},
		],
	},
	{
		id: "delivery",
		title: "Subscriptions, history, expiration & control",
		blurb: "How readers join live, seek the past, expire stale groups, prioritize tracks, and recover from failures.",
		features: [
			{
				id: "subscribe-vs-fetch",
				name: "Live vs historical reads (`SUBSCRIBE` / `FETCH`)",
				summary:
					"`moq-lite-07` merged history into multi-range `SUBSCRIBE`; `moq-lite-08` and `kixel-00` re-split forward-only `SUBSCRIBE` from bounded `FETCH` (adding `FETCH_UPDATE` priority and `Max Groups = 0` metadata reads). `moq-transport` uses `Location Filter` + `FILL_PARAMETERS` (d20+) or Joining `FETCH` (d18), with no `FETCH_UPDATE`.",
				lite: { status: "split", label: "07 → 08", note: "`07` ranges · `08` split" },
				kixel: { status: "native", label: "Split", note: "`0x22` Sub · `0x23` Fetch" },
				ietf: { status: "partial", label: "Split", note: "Filter + `FILL` / `FETCH`" },
			},
			{
				id: "time-seeking",
				name: "Time-based seeking & `LiveBack(D)`",
				summary:
					"`moq-lite` and `kixel-net` address history by media timestamp `Time(t)` (landing on the covering group) or `LiveBack(D)` milliseconds behind live. `moq-transport` addresses only by group/object IDs or group count.",
				lite: { status: "native", label: "Native", note: "`Time(t)` & `LiveBack(D)`" },
				kixel: { status: "native", label: "Native", note: "Inherits `moq-lite`" },
				ietf: { status: "omitted", label: "Omitted", note: "Group/object IDs only" },
			},
			{
				id: "mid-group-failover",
				name: "Seamless mid-group failover & resume",
				summary:
					"`Position(Group Key, Frame Start)` plus `(Identity, Epoch)` resumes a subscription on another route or CDN at the exact next missing frame without resending bytes (`lite-07` also had `Handover`).",
				lite: { status: "native", label: "Native", note: "`Position` + `Identity`" },
				kixel: { status: "native", label: "Native", note: "Across routed paths" },
				ietf: { status: "omitted", label: "Omitted", note: "No identity; ID gaps" },
			},
			{
				id: "pause-resume",
				name: "Pause / resume delivery (`FORWARD` / `PAUSED`)",
				summary:
					"`moq-transport` lets a subscriber pause object delivery while keeping the subscription slot open (`FORWARD=0/1` in d18–22, `PAUSED=0/1` in d23). `moq-lite` and `kixel-net` unsubscribe instead.",
				lite: { status: "omitted", label: "Omitted", note: "Unsubscribe instead" },
				kixel: { status: "omitted", label: "Omitted", note: "Unsubscribe instead" },
				ietf: { status: "native", label: "Native", note: "`FORWARD` / `PAUSED`" },
			},
			{
				id: "range-filters",
				name: "Subgroup, object, priority & property filters",
				summary:
					"`moq-transport` d20+ defines Range Filters (`0x25`–`0x28`), `TRACK_PROPERTY_FILTER` (`0x29`), and `MAX_FILTER_RANGES` to filter within a subscription or fetch.",
				lite: { status: "omitted", label: "Omitted" },
				kixel: { status: "omitted", label: "Omitted" },
				ietf: { status: "native", label: "Native", note: "d20+ `0x25`–`0x29`" },
			},
			{
				id: "rendezvous",
				name: "Rendezvous waiting (`RENDEZVOUS_TIMEOUT`)",
				summary:
					"`moq-transport` lets `SUBSCRIBE` wait up to `RENDEZVOUS_TIMEOUT` ms for a publisher to appear. `moq-lite` and `kixel-net` rely on discovery (`ANNOUNCE` + `SYNCED`) instead.",
				lite: { status: "omitted", label: "Omitted", note: "Watch discovery" },
				kixel: { status: "omitted", label: "Omitted", note: "Watch discovery" },
				ietf: { status: "native", label: "Native", note: "`RENDEZVOUS_TIMEOUT`" },
			},
			{
				id: "expiration",
				name: "Staleness budget vs delivery timeouts",
				summary:
					"`moq-lite` and `kixel-net` expire only superseded groups (`Max Delay` / `Publisher Max Age`, reset `OLD`); the latest group never expires while live. `moq-transport`'s `OBJECT_DELIVERY_TIMEOUT`, `SUBGROUP_DELIVERY_TIMEOUT`, and `MAX_CACHE_DURATION` can cut even the newest group.",
				lite: { status: "native", label: "Latest safe", note: "`Max Delay` + `Max Age`" },
				kixel: { status: "native", label: "Latest safe", note: "MoQ & MoQ Push" },
				ietf: { status: "partial", label: "TTL / timeout", note: "Can drop latest group" },
			},
			{
				id: "priority-order",
				name: "Priority scale & mutable delivery order",
				summary:
					"`moq-lite` and `kixel-net` rank higher numbers first (signed subscriber `-128..127` > unsigned publisher `0..255`) and allow changing `Order` live via `SUBSCRIBE_UPDATE`. `moq-transport` ranks lower `0..255` first (default `128`) and freezes `GROUP_ORDER` after `SUBSCRIBE`.",
				lite: { status: "native", label: "Higher wins", note: "Signed; mutable `Order`" },
				kixel: { status: "native", label: "Higher wins", note: "Same on MoQ & Push" },
				ietf: { status: "partial", label: "Lower wins", note: "`0..255`; fixed order" },
			},
			{
				id: "refresh",
				name: "Dynamic group / keyframe refresh",
				summary:
					"`moq-lite` and `kixel-net` declare byte-ratio `Refresh` and coalescing `Refresh Interval` in `Track Info` plus `SUBSCRIBE_UPDATE.Refresh`, judged per hop. `moq-transport` has `DYNAMIC_GROUPS` (`0x30`) + `NEW_GROUP_REQUEST` (`0x32`) forwarded toward the origin without built-in ratio or interval rules.",
				lite: { status: "native", label: "Native", note: "Ratio + interval" },
				kixel: { status: "native", label: "Native", note: "Inherits `moq-lite`" },
				ietf: { status: "partial", label: "Partial", note: "`NEW_GROUP_REQUEST`" },
			},
			{
				id: "timing-mode",
				name: "Live timing / metadata-only subscriptions",
				summary:
					"Payload-free live subscriptions (`Meta` in `lite-07`, `Mode = Timing` in `lite-08`) stream group/frame progress without media bytes for monitoring, indexing, and standby route failover. `moq-transport` only has one-shot `TRACK_STATUS`.",
				lite: { status: "split", label: "07 → 08", note: "`07` Meta · `08` Timing" },
				kixel: { status: "native", label: "Native", note: "`Mode = Timing`" },
				ietf: { status: "omitted", label: "Omitted", note: "One-shot `TRACK_STATUS`" },
			},
			{
				id: "skip-vs-drop",
				name: "Live skip vs drop accounting",
				summary:
					"`moq-lite` and `kixel-net` separate permanent cached retractions (`SUBSCRIBE_SKIP` + `SKIP` reset) from uncached misses (`SUBSCRIBE_DROP`), paired with `RESET_STREAM_AT` accounting (`PUBLISH_DROP` + `PUBLISH_END` count on Push). `moq-transport` has `PUBLISH_DONE` stream counts and `FETCH` range markers.",
				lite: { status: "native", label: "Native", note: "`SKIP` vs `DROP`" },
				kixel: { status: "native", label: "Native", note: "MoQ + `PUBLISH_DROP`" },
				ietf: { status: "partial", label: "Partial", note: "`PUBLISH_DONE` count" },
			},
		],
	},
	{
		id: "discovery",
		title: "Discovery & on-demand work",
		blurb: "How endpoints discover broadcasts, list tracks, hide internal paths, and run worker pools.",
		features: [
			{
				id: "solicited-discovery",
				name: "Solicited-only batched prefix edits",
				summary:
					"One ordered unidirectional stream (`0x3`) per peer carries batched `ANNOUNCE_REQUEST`/`CLAIM_REQUEST` add/remove edits, `ANNOUNCE_OK`/`CLAIM_OK`, and implicit IDs. `moq-transport` mixes unsolicited `PUBLISH_NAMESPACE` with per-prefix `SUBSCRIBE_NAMESPACE` streams.",
				lite: { status: "native", label: "Native", note: "Single stream `0x3`" },
				kixel: { status: "native", label: "Native", note: "Per-service stream `0x3`" },
				ietf: { status: "extension", label: "Extension", note: "`draft-lcurley-moq-solicit`" },
			},
			{
				id: "synced-marker",
				name: "Initial discovery sync marker (`SYNCED`)",
				summary:
					"`SYNCED(Prefix ID)` marks the end of the initial snapshot so players immediately distinguish offline from still loading. Core `moq-transport` has no sync boundary.",
				lite: { status: "native", label: "Native", note: "`SYNCED(Prefix ID)`" },
				kixel: { status: "native", label: "Native", note: "`SYNCED(Prefix ID)`" },
				ietf: { status: "extension", label: "Extension", note: "`moq-namespace-count`" },
			},
			{
				id: "hidden-paths",
				name: "Hidden `.`-prefixed paths",
				summary:
					"Segments starting with `.` (such as `.stats/node`) stay out of discovery unless the requester sets `Hidden = 1`, while direct subscriptions still work.",
				lite: { status: "native", label: "Native", note: "`Hidden = 0/1`" },
				kixel: { status: "native", label: "Native", note: "`Hidden = 0/1`" },
				ietf: { status: "extension", label: "Extension", note: "`draft-lcurley-moq-hidden`" },
			},
			{
				id: "track-discovery",
				name: "Track discovery & failover resync",
				summary:
					"`TRACKS` (`0x8`/`0x28`) lists a broadcast's tracks with `ADD`, `REMOVE` (unlisted), `FINISH` (ended), `SYNCED`, and `TRACKS_INCOMPLETE` during reconciliation. `moq-transport`'s `SUBSCRIBE_TRACKS` answers via `PUBLISH` + `PUBLISH_SKIPPED` with no `SYNCED` or resync signal.",
				lite: { status: "native", label: "Native", note: "`TRACKS` + resync" },
				kixel: { status: "native", label: "Native", note: "MoQ stream `0x28`" },
				ietf: { status: "partial", label: "Partial", note: "`SUBSCRIBE_TRACKS`" },
			},
			{
				id: "worker-pools",
				name: "On-demand capability claims & worker pools",
				summary:
					"Prefix claims explicitly advertise capability rather than inventory, spreading requests across pools with FNV-1a Rendezvous Hashing and distinguishing `NOT_FOUND` (final) from `UNROUTABLE` (re-resolve).",
				lite: { status: "native", label: "Native", note: "FNV-1a pool hash" },
				kixel: { status: "native", label: "Native", note: "+ `NO_CAPACITY` retry" },
				ietf: { status: "partial", label: "Partial", note: "No pool hash contract" },
			},
		],
	},
	{
		id: "auth",
		title: "Authentication & authorization",
		blurb: "Presenting credentials, renewing expiring tokens, learning granted scope, and attesting callers.",
		features: [
			{
				id: "inband-auth",
				name: "In-band session credential stream (`AUTH`)",
				summary:
					"Dedicated bidirectional `Auth` stream adds, renews, and revokes multiple credentials live without reconnecting, with retryable vs terminal `AUTH_ERROR`. `moq-transport` attaches `AUTHORIZATION_TOKEN` to `SETUP` and individual requests/`REQUEST_UPDATE`.",
				lite: { status: "native", label: "Native", note: "Stream `0x7`" },
				kixel: { status: "native", label: "Native", note: "Link stream `0x2`" },
				ietf: { status: "partial", label: "Per-request", note: "No session `AUTH` stream" },
			},
			{
				id: "wire-grants",
				name: "Wire-visible grant scope (`AUTH_GRANT` / `AUTH_OK`)",
				summary:
					"The granting endpoint sends the exact authorized path prefixes and `Expires` (`Publish`/`Subscribe` on `moq-lite`, sent unasked in `08`; six isolated sets on `kixel-net`), plus `Above` grant clamping. `moq-transport` never reports granted scope on the wire.",
				lite: { status: "split", label: "2 grant sets", note: "`08` sends unasked" },
				kixel: { status: "native", label: "6 grant sets", note: "Pub/Sub, Dial/Acc, Push/Lis" },
				ietf: { status: "omitted", label: "Omitted" },
			},
			{
				id: "token-alias-cache",
				name: "Auth token alias cache",
				summary:
					"`moq-transport` defines `MAX_AUTH_TOKEN_CACHE_SIZE` with `REGISTER`, `USE_ALIAS`, and `DELETE` to avoid repeating tokens across requests. Unneeded when credentials live on an `Auth` stream.",
				lite: { status: "omitted", label: "Omitted", note: "Unneeded w/ `AUTH`" },
				kixel: { status: "omitted", label: "Omitted", note: "Unneeded w/ `AUTH`" },
				ietf: { status: "native", label: "Native", note: "Stateful alias cache" },
			},
			{
				id: "relay-metadata",
				name: "Connection-bound credentials & relay `Metadata`",
				summary:
					"`kixel-net` binds credentials to host, path, and server certificate, and has the first routing node inject authenticated `Metadata` into `DIAL`, `DIAL_DATAGRAM`, and `PUBLISH` (refusing edge-supplied metadata with `UNAUTHORIZED`).",
				lite: { status: "omitted", label: "Omitted" },
				kixel: { status: "native", label: "Native", note: "Relay-attested caller" },
				ietf: { status: "omitted", label: "Omitted" },
			},
		],
	},
	{
		id: "routing",
		title: "Relay mesh routing & federation",
		blurb: "Multi-hop relay topologies, loop freedom, upstream isolation, and instant failure convergence.",
		features: [
			{
				id: "path-vector",
				name: "Built-in path-vector mesh routing",
				summary:
					"`ROUTE`, `ROUTE_END`, and `DEAD` advertise up to 32 `(Node ID, Session Number)` hops with `Priority`, `Cost`, and `Draining` and converge with no hold timers. Moved from `moq-lite-07` into `kixel-net` in `lite-08`; explicitly out of scope in `moq-transport`.",
				lite: { status: "split", label: "07 → 08", note: "`07` yes · `08` moved" },
				kixel: { status: "native", label: "Native", note: "Per-service `Routing = 1`" },
				ietf: { status: "extension", label: "Extension", note: "`draft-lcurley-moq-cluster`" },
			},
			{
				id: "claim-floor",
				name: "Revision-ordered claim copies (`CLAIM_FLOOR`)",
				summary:
					"Per-origin monotonic `Revision` numbers on claim batches ensure stale copies from slower paths never withdraw or revive claims during mesh churn.",
				lite: { status: "split", label: "07 → 08", note: "`07` `ANNOUNCE_FLOOR`" },
				kixel: { status: "native", label: "Native", note: "`CLAIM_FLOOR` batches" },
				ietf: { status: "omitted", label: "Omitted" },
			},
			{
				id: "claim-reach",
				name: "Per-claim detour & unreachability (`CLAIM_REACH`)",
				summary:
					"`OPEN` / `DETOUR` / `SHUT` tells neighbors when a claim has no working path through a node so traffic routes around dead ends without corrupting origin revisions or looping.",
				lite: { status: "omitted", label: "Omitted" },
				kixel: { status: "native", label: "Native", note: "`OPEN` / `DETOUR` / `SHUT`" },
				ietf: { status: "omitted", label: "Omitted" },
			},
			{
				id: "marked-upstream",
				name: "Valley-free upstream transit prevention (`Marked`)",
				summary:
					"`Marked` Node IDs stop a relay from transiting traffic between two marked uplinks (for example, keeping CDN-to-CDN transit off a local network).",
				lite: { status: "split", label: "07 → 08", note: "`07` yes · `08` moved" },
				kixel: { status: "native", label: "Native", note: "`Node ID.Marked`" },
				ietf: { status: "omitted", label: "Omitted" },
			},
			{
				id: "relay-path",
				name: "Data-plane request loop breaking (`Relay Path`)",
				summary:
					"`SUBSCRIBE_PATH`, `FETCH_PATH`, and `DATAGRAMS_PATH` carry the live relay hop list on MoQ requests so transient loops during concurrent failovers break immediately.",
				lite: { status: "omitted", label: "Omitted" },
				kixel: { status: "native", label: "Native", note: "On Sub / Fetch / Dgram" },
				ietf: { status: "omitted", label: "Omitted" },
			},
			{
				id: "edge-chain",
				name: "Edge-link loop prevention (`Chain`)",
				summary:
					"`Chain` lists traversed Relay IDs on claims crossing non-routing links, catching cycles without full route exchange (`moq-lite-08` expects cycle-free edge topologies or `kixel-net`).",
				lite: { status: "split", label: "07 → 08", note: "`07` yes · `08` moved" },
				kixel: { status: "native", label: "Native", note: "Up to 31 relays" },
				ietf: { status: "extension", label: "Extension", note: "`HOP_PATH` (`moq-cluster`)" },
			},
		],
	},
];

export const SUMMARY = {
	moqOnly: [
		"Transport-level timestamps, time-based seeking (`Time(t)`), and `LiveBack(D)`",
		"Publisher `Identity` + `Epoch` and seamless mid-group failover via `Position`",
		"`Prev` predecessor links and `GROUP_END_AT` for provable cache answers (`lite-08` / `kixel-00`)",
		"Non-expiring latest group (`Max Delay` / `Publisher Max Age`) and live-mutable `Order`",
		"Payload-free `Timing` / `Meta` subscriptions, `PROBE` bandwidth probing, and built-in per-group DEFLATE",
		"Solicited batched discovery, `SYNCED`, `.`-hidden paths, `TRACKS` with `TRACKS_INCOMPLETE`, and FNV-1a worker pools",
		"In-band `AUTH` streams with wire-visible prefix grants (6 isolated rights on `kixel-net`) and relay-attested `Metadata`",
		"Timerless path-vector mesh routing (`ROUTE`, `DEAD`, `CLAIM_FLOOR`, `CLAIM_REACH`, `Marked`, `Relay Path`, `Chain`)",
		"1:1 routed Tunnels, 1:1 Datagram Flows, and N:1 uncached anycast MoQ Push (`kixel-net`)",
		"Native QMux over TCP/TLS & WebSocket bindings with datagrams and `RESET_STREAM_AT`",
	],
	ietfOnly: [
		"Subgroups (multiple parallel QUIC streams per group) and sparse `Object ID` gaps",
		"Typed Track & Object KVP Properties, `IMMUTABLE_PROPERTIES`, and Mandatory Track Properties (bridged opaquely via `Ext` in `lite-08` / `kixel-00`)",
		"Multi-publisher shared namespaces (fanning `SUBSCRIBE` out to every matching publisher)",
		"Unsolicited pub/sub `PUBLISH` offers and `SUBSCRIBE_TRACKS`",
		"Subscription pause/resume (`FORWARD` / `PAUSED`), Range & Track Property Filters, and `RENDEZVOUS_TIMEOUT`",
		"`AUTHORIZATION_TOKEN` alias caching, per-request `GOAWAY`, `REDIRECT`, and arbitrary binary namespace tuples",
	],
};

export interface ReferenceLink {
	name: string;
	note: string;
	href: string;
}

export const REFERENCES: { core: ReferenceLink[]; extensions: ReferenceLink[] } = {
	core: [
		{
			name: "draft-lcurley-moq-lite",
			note: "moq-lite-08 working draft & lite-07 changelog",
			href: "https://doc.moq.dev/draft/moq-lite",
		},
		{
			name: "draft-lcurley-kixel",
			note: "kixel-00 link, routing, tunnels, flows & push",
			href: "https://doc.moq.dev/draft/kixel",
		},
		{
			name: "draft-ietf-moq-transport",
			note: "IETF MoQ Transport working-group draft",
			href: "https://datatracker.ietf.org/doc/draft-ietf-moq-transport/",
		},
		{
			name: "INTEROP.md",
			note: "Observed moq-transport interop & intentional deviations",
			href: "https://github.com/moq-dev/moq/blob/main/rs/moq-net/INTEROP.md",
		},
		{
			name: "Standards overview",
			note: "Version negotiation, MSF, and LOC",
			href: "https://doc.moq.dev/concept/standard",
		},
	],
	extensions: [
		{
			name: "moq-timestamp",
			note: "ID timestamps (`ID_TIMESCALE`, `TIMESTAMP_TIE`, `GROUP_FIN`)",
			href: "https://doc.moq.dev/draft/moq-timestamp",
		},
		{
			name: "moq-flate",
			note: "Per-subgroup DEFLATE (`FLATE`, `COMPRESSION`, `INFLATED_SIZE`)",
			href: "https://doc.moq.dev/draft/moq-flate",
		},
		{
			name: "moq-cluster",
			note: "Relay mesh hop lists & route cost (`HOP_PATH`, `ROUTE_COST`)",
			href: "https://doc.moq.dev/draft/moq-cluster",
		},
		{
			name: "moq-solicit",
			note: "Opt out of unsolicited `PUBLISH_NAMESPACE`",
			href: "https://doc.moq.dev/draft/moq-solicit",
		},
		{
			name: "moq-namespace-count",
			note: "Initial `NAMESPACE` count for discovery sync",
			href: "https://doc.moq.dev/draft/moq-namespace-count",
		},
		{
			name: "moq-hidden",
			note: "Hide `.`-prefixed namespaces from discovery",
			href: "https://doc.moq.dev/draft/moq-hidden",
		},
		{
			name: "moq-socket",
			note: "Client/server sockets over plain MoQ tracks",
			href: "https://doc.moq.dev/draft/moq-socket",
		},
	],
};

function hasNative(cell: Cell): boolean {
	return cell.status === "native" || cell.status === "split";
}

/** Which filter buckets a feature belongs to, derived directly from its three protocol cells. */
export function featureFilters(feature: Feature): FilterId[] {
	const out: FilterId[] = ["all"];
	const liteNative = hasNative(feature.lite);
	const kixelNative = hasNative(feature.kixel);
	const ietfNative = feature.ietf.status === "native";

	if ((liteNative || kixelNative) && !ietfNative) out.push("moq-only");
	if (kixelNative && feature.lite.status === "omitted" && !ietfNative) out.push("kixel-only");
	if (ietfNative && !liteNative && !kixelNative) out.push("ietf-only");
	if (feature.lite.status === "split") out.push("lite-split");
	return out;
}

/** Lowercase search haystack for a feature row (strip backticks so code identifiers match directly). */
export function searchText(feature: Feature, sectionTitle = ""): string {
	return [
		sectionTitle,
		feature.name,
		feature.summary,
		feature.lite.label,
		feature.lite.note ?? "",
		feature.kixel.label,
		feature.kixel.note ?? "",
		feature.ietf.label,
		feature.ietf.note ?? "",
	]
		.join(" ")
		.replaceAll("`", "")
		.toLowerCase();
}

/** Whether a feature matches the active filter pill and search query. */
export function matchesFilter(feature: Feature, filter: FilterId, query = "", sectionTitle = ""): boolean {
	if (!featureFilters(feature).includes(filter)) return false;
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	const haystack = searchText(feature, sectionTitle);
	return needle.split(/\s+/).every((term) => haystack.includes(term));
}

export function allFeatures(): Feature[] {
	return SECTIONS.flatMap((section) => section.features);
}

export function countByFilter(): Record<FilterId, number> {
	const counts: Record<FilterId, number> = {
		all: 0,
		"moq-only": 0,
		"kixel-only": 0,
		"ietf-only": 0,
		"lite-split": 0,
	};
	for (const feature of allFeatures()) {
		for (const id of featureFilters(feature)) counts[id] += 1;
	}
	return counts;
}

/** Split text on backtick-delimited inline code segments so templates render `<code>` safely without `set:html`. */
export function formatInline(text: string): Array<{ text: string; code: boolean }> {
	const parts: Array<{ text: string; code: boolean }> = [];
	const segments = text.split("`");
	for (let i = 0; i < segments.length; i++) {
		const segment = segments[i];
		if (!segment) continue;
		// An odd trailing segment means an unmatched backtick; keep it as plain text.
		const code = i % 2 === 1 && i < segments.length - 1;
		parts.push({ text: segment, code });
	}
	return parts;
}
