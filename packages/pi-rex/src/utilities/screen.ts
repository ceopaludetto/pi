const SEPARATOR_PATTERN = /^─+$/;

/** Drops blank lines and horizontal rules from a captured screen and keeps its last `lines` lines. */
export function cleanScreen(screen: string, lines: number): string {
	return screen
		.split("\n")
		.filter((line) => line.trim() && !SEPARATOR_PATTERN.test(line.trim()))
		.slice(-lines)
		.join("\n");
}
