interface Point {
	x: number;
	y: number;
}

export function pointAlong(a: Point, b: Point, via: Point | undefined, t: number) {
	if (!via) return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
	const u = 1 - t;
	return {
		x: u * u * a.x + 2 * u * t * via.x + t * t * b.x,
		y: u * u * a.y + 2 * u * t * via.y + t * t * b.y,
	};
}
