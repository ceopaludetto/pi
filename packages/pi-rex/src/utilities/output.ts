import type { Shown } from "./types";

import { Buffer } from "node:buffer";

import { DEFAULT_MAX_BYTES, formatSize, truncateTail } from "@earendil-works/pi-coding-agent";

/**
 * The last `lines` lines of `text`, at most Pi's output limit of DEFAULT_MAX_BYTES (50 KB), and how many earlier
 * lines were left out. One line longer than the limit keeps its end.
 */
export function lastLines(text: string, lines: number): Shown {
	const all = text.replace(/\n$/, "").split("\n");
	const kept = all.slice(Math.max(0, all.length - lines)).join("\n");

	// Lines first, as the screen counts them; Pi's truncateTail then caps bytes only.
	const cut = truncateTail(kept, { maxLines: Number.MAX_SAFE_INTEGER, maxBytes: DEFAULT_MAX_BYTES });

	if (cut.truncatedBy !== "bytes")
		return { text: kept, omitted: all.length - Math.min(lines, all.length), cutFrom: undefined };

	return { text: cut.content, omitted: all.length - cut.content.split("\n").length, cutFrom: Buffer.byteLength(kept) };
}

/** The line a reply puts before a cut screen, or "" when nothing was left out. */
export function omittedNote(shown: Shown): string {
	if (shown.cutFrom !== undefined) {
		return [
			`[showing the last ${formatSize(DEFAULT_MAX_BYTES)} of ${formatSize(shown.cutFrom)};`,
			` ${shown.omitted} earlier lines omitted]\n`,
		].join("");
	}

	return shown.omitted > 0 ? `[${shown.omitted} earlier lines omitted]\n` : "";
}
