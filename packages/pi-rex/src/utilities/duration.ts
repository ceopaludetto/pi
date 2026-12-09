export function formatDuration(milliseconds: number): string {
	const seconds = Math.floor(milliseconds / 1000);

	if (seconds < 60)
		return `${seconds}s`;

	return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, "0")}s`;
}
