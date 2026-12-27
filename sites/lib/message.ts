// Replace the pending status with either the player or a helpful error.
export function loading(text: string) {
	const status = document.createElement("p");
	status.className = "message";
	status.setAttribute("role", "status");
	status.textContent = text;
	document.body.replaceChildren(status);
}

export function failure(title: string, error: unknown, ...links: [label: string, href: string][]) {
	const message = document.createElement("div");
	message.className = "message";
	message.setAttribute("role", "alert");
	const heading = document.createElement("strong");
	heading.textContent = title;
	const detail = document.createElement("p");
	detail.textContent = error instanceof Error ? error.message : String(error);
	const retry = document.createElement("button");
	retry.type = "button";
	retry.textContent = "Retry";
	retry.addEventListener("click", () => location.reload());
	message.append(heading, detail, retry);
	for (const [label, href] of links) {
		const link = document.createElement("a");
		link.href = href;
		link.textContent = label;
		message.append(link);
	}
	document.body.replaceChildren(message);
}
