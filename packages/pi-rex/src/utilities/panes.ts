import type { Opened, Pane, PaneMatch, Registry } from "./types";

import { MINIMUM_SUFFIX_LENGTH } from "~/configuration/settings";

/** The opened terminal `target` names, by label or block id. */
export function findOpened(registry: Registry, target: string): Opened | undefined {
	return registry.get(target) ?? [...registry.values()].find((opened) => opened.label === target);
}

export function isBlockId(target: string): boolean {
	return target.startsWith("block:");
}

/**
 * The pane `target` names, as the rex CLI reads targets: a full id, an id ending (with or without "block:", at least
 * 4 characters), or a label. An exact id wins over endings and labels.
 */
export function matchPane(panes: readonly Pane[], target: string): PaneMatch {
	const bare = target.replace(/^block:/, "");
	const exact = panes.find((pane) => pane.block === target || pane.block === `block:${bare}`);

	if (exact !== undefined)
		return { kind: "Found", pane: exact };

	const hits = panes.filter((pane) =>
		pane.label === target || (bare.length >= MINIMUM_SUFFIX_LENGTH && pane.block.endsWith(bare)),
	);

	const [first, second, ...rest] = hits;

	if (first === undefined)
		return { kind: "None" };

	if (second === undefined)
		return { kind: "Found", pane: first };

	return { kind: "Ambiguous", panes: [first, second, ...rest] };
}
