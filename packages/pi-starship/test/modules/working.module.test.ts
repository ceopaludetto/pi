import type { ModuleContext } from "../../src/utilities/types";
import type { WorkingState } from "../../src/utilities/working";

import { stripAnsi } from "@ceo.paludetto/pi-utilities";
import { describe, expect, test } from "vite-plus/test";

import { WorkingModule } from "../../src/modules/working.module";

function render(working: WorkingState | undefined): string | null {
	const context = {
		getStatuses: (): ReadonlyMap<string, string> => new Map(),
		getThinkingLevel: () => "off",
		getWidth: () => 120,
		getWorking: () => working,
	};

	const rendered = new WorkingModule(context as ModuleContext).render();

	return rendered === null ? null : stripAnsi(rendered);
}

describe("WorkingModule", () => {
	test("renders nothing while the agent is idle", () => {
		expect(render(undefined)).toBeNull();
	});

	test("renders only the spinner while the agent works", () => {
		expect(render({ frame: "⠙", elapsedMilliseconds: 12_000 })).toBe("⠙");
	});
});
