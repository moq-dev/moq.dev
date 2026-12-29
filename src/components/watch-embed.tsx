import { player, snippet, watchEmbed } from "@/lib/embed";

export default function Embed() {
	const broadcast = watchEmbed(location.search);
	if (!broadcast) return <p>Choose a broadcast to generate an embed.</p>;
	return (
		<pre>
			<code class="language-html">{snippet(broadcast.src, player)}</code>
		</pre>
	);
}
