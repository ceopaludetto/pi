const ESCAPE_CHARACTER = "\x1B";
const ANSI_SGR_PATTERN = new RegExp(`${ESCAPE_CHARACTER}\\[[0-9;]*m`, "g");

export function capitalizeFirst(text: string): string {
	if (!text)
		return text;

	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatTokenCount(count: number): string {
	if (count < 1000)
		return `${count}`;

	if (count < 1_000_000)
		return `${(count / 1000).toFixed(1)}k`;

	return `${(count / 1_000_000).toFixed(1)}M`;
}

export function stripAnsi(text: string): string {
	return text.replace(ANSI_SGR_PATTERN, "");
}
