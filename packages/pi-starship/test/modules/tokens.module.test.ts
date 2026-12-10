import type { ModuleContext } from "../../src/utilities/types";
import type { ContextUsage } from "@earendil-works/pi-coding-agent";

import { stripAnsi } from "@ceo.paludetto/pi-utilities";
import { describe, expect, test } from "vite-plus/test";

import { formatContextUsage, TokensModule } from "../../src/modules/tokens.module";

type TestUsage = {
	input: number;
	output: number;
	cacheRead?: number;
	cacheWrite?: number;
	cost?: number;
};

function assistantEntry(usage: TestUsage) {
	return {
		type: "message",
		message: {
			role: "assistant",
			usage: {
				input: usage.input,
				output: usage.output,
				cacheRead: usage.cacheRead ?? 0,
				cacheWrite: usage.cacheWrite ?? 0,
				cost: { total: usage.cost ?? 0 },
			},
		},
	};
}

function render(usages: TestUsage[], contextUsage?: ContextUsage): string | null {
	const context = {
		getStatuses: (): ReadonlyMap<string, string> => new Map(),
		getThinkingLevel: () => "off",
		getWidth: () => 120,
		getWorking: () => undefined,
		getContextUsage: () => contextUsage,
		sessionManager: { getBranch: () => usages.map(assistantEntry) },
	};

	// The fake provides only the parts of the extension context the module reads.
	// ast-grep-ignore: no-chained-type-assertions-typescript
	const rendered = new TokensModule(context as unknown as ModuleContext).render();

	return rendered === null ? null : stripAnsi(rendered);
}

describe("formatContextUsage", () => {
	test("formats the percent and the context window", () => {
		expect(formatContextUsage({ tokens: 105_000, contextWindow: 1_000_000, percent: 10.5 })).toBe("10.5%/1.0M");
	});

	test("shows an unknown percent after compaction", () => {
		expect(formatContextUsage({ tokens: null, contextWindow: 200_000, percent: null })).toBe("?/200.0k");
	});
});

describe("TokensModule", () => {
	test("renders nothing before the first response", () => {
		expect(render([])).toBeNull();
	});

	test("renders tokens and cost", () => {
		expect(render([{ input: 1500, output: 300, cost: 0.0123 }])).toBe("↑1.5k/↓300/$0.012");
	});

	test("adds the context usage", () => {
		const contextUsage = { tokens: 105_000, contextWindow: 1_000_000, percent: 10.5 };

		expect(render([{ input: 1500, output: 300 }], contextUsage)).toBe("↑1.5k/↓300/$0.000 10.5%/1.0M");
	});

	test("adds the cache hit rate of the latest response", () => {
		const usages = [
			{ input: 1000, output: 100, cacheWrite: 9000 },
			{ input: 100, output: 100, cacheRead: 9000, cacheWrite: 900 },
		];

		expect(render(usages)).toBe("↑1.1k/↓200/$0.000 ⚡\uFE0E90.0%");
	});

	test("omits the cache hit rate when the provider reports no cache", () => {
		expect(render([{ input: 1000, output: 100 }])).toBe("↑1.0k/↓100/$0.000");
	});
});
