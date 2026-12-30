// Builds without an explicit mode have no .env file. Use the live sites there.
export const publisher = {
	src: import.meta.env.PUBLIC_PUBLISH_URL ?? "https://moq.pub",
	allow: "camera; microphone; display-capture; autoplay; fullscreen; clipboard-write",
	// Leave room above the 16:9 preview for the share controls, which wrap on mobile.
	style: "border:0;width:100%;aspect-ratio:3/2;min-height:20rem",
};
export const watchUrl = import.meta.env.PUBLIC_WATCH_URL ?? "https://moq.watch";
export const player = { allow: "autoplay; fullscreen", style: "border:0;width:100%;aspect-ratio:16/9" };

// Both the player and its copyable snippet must point to the same broadcast.
export function watchEmbed(search: string) {
	const params = new URLSearchParams(search);
	const project = params.get("project");
	const name = params.get("name");
	if (!project || !name) return;
	const segments = [...project.split("/"), ...name.split("/")];
	if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
		return;
	}

	const url = new URL(watchUrl);
	url.pathname = [project, ...name.split("/")].map(encodeURIComponent).join("/");
	for (const key of ["relay", "cloudflare", "jwt"]) {
		const value = params.get(key);
		if (value) url.searchParams.set(key, value);
	}
	return { name, src: url.href };
}

export function snippet(src: string, { allow, style }: typeof player) {
	const escaped = src.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
	return `<iframe src="${escaped}" allow="${allow}" style="${style}"></iframe>`;
}
