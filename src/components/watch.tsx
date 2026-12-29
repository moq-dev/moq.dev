import "@moq/watch/support/element";
import { player, watchEmbed } from "@/lib/embed";

export default function Watch() {
	const broadcast = watchEmbed(location.search);
	if (!broadcast) {
		return (
			<p role="alert">
				Specify both ?project= and &amp;name= to watch a broadcast.{" "}
				<a href="/watch?project=demo&name=bbb.hang">Watch Big Buck Bunny</a>
			</p>
		);
	}

	return (
		<>
			<div class="mb-8">
				<h3 class="inline">Broadcast:</h3>{" "}
				<a href={broadcast.src} class="ml-2 text-2xl">
					{broadcast.name}
				</a>
			</div>
			<iframe title="MoQ player" src={broadcast.src} {...player} class="rounded-2xl" />
			<moq-watch-support prop:show="error" />
		</>
	);
}
