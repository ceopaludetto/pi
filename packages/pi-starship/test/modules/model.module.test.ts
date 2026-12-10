import type { ModuleContext } from "../../src/utilities/types";

import { stripAnsi } from "@ceo.paludetto/pi-utilities";
import { describe, expect, test } from "vite-plus/test";

import { ModelModule } from "../../src/modules/model.module";

function render(model: { name: string; provider: string } | undefined, thinkingLevel = "off"): string | null {
	const displayNames = new Map([["openai-codex", "ChatGPT Plan"], ["opencode-go", "OpenCode Go"]]);

	const context = {
		model,
		getThinkingLevel: () => thinkingLevel,
		modelRegistry: { getProviderDisplayName: (provider: string) => displayNames.get(provider) ?? provider },
	};

	// The fake provides only the parts of the extension context the module reads.
	// ast-grep-ignore: no-chained-type-assertions-typescript
	const rendered = new ModelModule(context as unknown as ModuleContext).render();

	return rendered === null ? null : stripAnsi(rendered);
}

describe("ModelModule", () => {
	test("renders nothing without a model", () => {
		expect(render(undefined)).toBeNull();
	});

	test("shows the model name and the provider display name", () => {
		expect(render({ name: "GPT-6 Luna", provider: "openai-codex" })).toBe("GPT-6 Luna / ChatGPT Plan");
	});

	test("appends the thinking level when it is not off", () => {
		expect(render({ name: "Kimi K3", provider: "opencode-go" }, "high")).toBe("Kimi K3 / OpenCode Go (High)");
	});
});
