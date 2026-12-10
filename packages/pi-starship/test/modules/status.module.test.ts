import type { ModuleContext } from "../../src/utilities/types";

import { describe, expect, test } from "vite-plus/test";

import { StatusModule } from "../../src/modules/status.module";

function createContext(statuses: Record<string, string>): ModuleContext {
	const context = {
		getStatuses: (): ReadonlyMap<string, string> => new Map(Object.entries(statuses)),
		getThinkingLevel: () => "off",
		getWidth: () => 120,
		getWorking: () => undefined,
	};

	return context as ModuleContext;
}

describe("StatusModule", () => {
	test("renders the status published under its key", () => {
		const module = new StatusModule(createContext({ "rex-watch": "Watching A1 1m02s" }), "rex-watch");

		expect(module.render()).toBe("Watching A1 1m02s");
	});

	test("renders nothing when the key has no status", () => {
		const module = new StatusModule(createContext({ other: "text" }), "rex-watch");

		expect(module.render()).toBeNull();
	});

	test("renders nothing for a blank status", () => {
		const module = new StatusModule(createContext({ "rex-watch": "  \n " }), "rex-watch");

		expect(module.render()).toBeNull();
	});

	test("keeps the status on one line", () => {
		const module = new StatusModule(createContext({ "rex-watch": "A1 1m\nA2\t2m" }), "rex-watch");

		expect(module.render()).toBe("A1 1m A2 2m");
	});
});
