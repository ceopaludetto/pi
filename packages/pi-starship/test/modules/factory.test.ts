import type { ModuleContext } from "../../src/utilities/types";

import { describe, expect, test } from "vite-plus/test";

import { createModule } from "../../src/modules/factory";
import { ModelModule } from "../../src/modules/model.module";
import { StarshipModule } from "../../src/modules/starship.module";
import { StatusModule } from "../../src/modules/status.module";
import { TokensModule } from "../../src/modules/tokens.module";
import { WorkingModule } from "../../src/modules/working.module";

const context = {
	getStatuses: (): ReadonlyMap<string, string> => new Map([["rex-watch", "Watching A1"]]),
	getThinkingLevel: () => "off",
	getWidth: () => 120,
	getWorking: () => undefined,
} as ModuleContext;

describe("createModule", () => {
	test.each([
		["starship", StarshipModule],
		["model", ModelModule],
		["tokens", TokensModule],
		["working", WorkingModule],
	] as const)("creates the %s module", (name, moduleClass) => {
		expect(createModule(name, context)).toBeInstanceOf(moduleClass);
	});

	test("creates a status module bound to the key after the prefix", () => {
		const module = createModule("status:rex-watch", context);

		expect(module).toBeInstanceOf(StatusModule);
		expect(module.render()).toBe("Watching A1");
	});
});
