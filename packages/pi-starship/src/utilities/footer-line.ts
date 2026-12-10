import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

/**
 * Lays out one footer line: `left` against the left edge and `right` against the right edge, inside
 * `horizontalPadding` spaces on each side. Use the same padding as the prompt to align both.
 */
export function layoutFooterLine(left: string, right: string, width: number, horizontalPadding: number): string {
	const padding = " ".repeat(horizontalPadding);
	const contentWidth = Math.max(0, width - horizontalPadding * 2);
	const gap = " ".repeat(Math.max(1, contentWidth - visibleWidth(left) - visibleWidth(right)));

	return padding + truncateToWidth(left + gap + right, contentWidth) + padding;
}
