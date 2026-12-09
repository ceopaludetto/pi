import { assert, describe, it } from "@effect/vitest";

import { findOpened, isBlockId, matchPane } from "~/utilities/panes";

describe("findOpened", () => {
	const registry = new Map([["block:b", { block: "block:b", label: "dev" }]]);

	it("finds by block id or label", () => {
		assert.strictEqual(findOpened(registry, "block:b")?.label, "dev");
		assert.strictEqual(findOpened(registry, "dev")?.block, "block:b");
		assert.isUndefined(findOpened(registry, "other"));
	});
});

describe("matchPane", () => {
	const first = { block: "block:aaaa7460d8", label: "logs", window: undefined, isTerminal: true };
	const second = { block: "block:bbbb7460d8", label: "logs2", window: undefined, isTerminal: true };
	const panes = [first, second];

	it("prefers an exact id, then a label, then an id ending of at least four characters", () => {
		assert.deepStrictEqual(matchPane(panes, "block:aaaa7460d8"), { kind: "Found", pane: first });
		assert.deepStrictEqual(matchPane(panes, "logs2"), { kind: "Found", pane: second });
		assert.deepStrictEqual(matchPane(panes, "bbbb7460d8"), { kind: "Found", pane: second });
		assert.deepStrictEqual(matchPane(panes, "d8"), { kind: "None" });
	});

	it("reports an ending that names several panes as ambiguous", () => {
		assert.deepStrictEqual(matchPane(panes, "7460d8"), { kind: "Ambiguous", panes: [first, second] });
	});
});

describe("isBlockId", () => {
	it("recognises the block: prefix", () => {
		assert.isTrue(isBlockId("block:abc"));
		assert.isFalse(isBlockId("abc"));
	});
});
