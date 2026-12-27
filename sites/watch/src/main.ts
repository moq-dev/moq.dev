// moq.watch — play the broadcast named by the path, e.g. /demo/bbb.hang.
//
// Everything that isn't part of the broadcast's identity stays in the query:
//   ?relay=<url>          Relay server URL (default: the relay this site was built for)
//   ?jwt=<token>          Appended to the relay URL as ?jwt=<token>
import { assets } from "@moq/watch";
import "@moq/watch/element";
import "@moq/watch/ui";

import * as Broadcast from "../../lib/broadcast";
import * as Message from "../../lib/message";
import * as Try from "../../lib/try";

const DEFAULT_RELAY = import.meta.env.PUBLIC_RELAY_URL ?? "https://cdn.moq.dev";

// Load the worklets the build emits to /assets/ rather than blob: URLs.
assets("/assets/");

const broadcast = Broadcast.parse(location.pathname);
if (broadcast) {
	void mount(broadcast).catch((error) => {
		Message.failure(
			"Couldn’t load the broadcast",
			error,
			["Watch Big Buck Bunny", "/demo/bbb.hang"],
			["Publish on moq.pub", "https://moq.pub/"],
		);
	});
} else {
	usage();
}

async function mount(broadcast: Broadcast.Broadcast) {
	Message.loading("Loading broadcast…");
	const api: Try.Api = { url: import.meta.env.PUBLIC_API_URL, shape: import.meta.env.PUBLIC_TRY_API };
	const params = await Try.watch(api, broadcast, new URLSearchParams(location.search));
	const relay = Broadcast.relay(broadcast, params, DEFAULT_RELAY);
	if (!relay) throw new Error("Invalid relay configuration.");

	const watch = document.createElement("moq-watch");
	watch.setAttribute("url", relay.toString());
	watch.setAttribute("name", broadcast.name);
	watch.appendChild(document.createElement("canvas"));

	const ui = document.createElement("moq-watch-ui");
	ui.appendChild(watch);

	document.body.replaceChildren(ui);
}

// Nothing in the path to watch, so say what one looks like.
function usage() {
	document.body.innerHTML = `
		<div class="message">
			<div class="brand">
				<img class="logo" src="/logo.svg" alt="moq" />
				<img class="wordmark" src="/wordmark.svg" alt="watch" />
			</div>
			<p>Watch a <a href="https://moq.dev/">Media over QUIC</a> broadcast.</p>
			<p>Put the project and broadcast in the path:<br />
			<a href="/demo/bbb.hang"><code>/demo/bbb.hang</code></a></p>
			<p>Publish your own at <a href="https://moq.pub/">moq.pub</a>, then watch
			it back at the same path here.</p>
			<p>Optional:<br />
			<code>?relay=https://cdn.moq.dev</code> &nbsp;
			<code>?jwt=&lt;token&gt;</code></p>
		</div>`;
}
