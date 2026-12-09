import { join } from "node:path";

import * as Effect from "effect/Effect";
import { afterEach, describe, expect, test } from "vite-plus/test";

import { normalizePluginName, resolveAgentDirectory, resolveSettingsDirectory, resolveSettingsPath } from "../../src";

const originalAgentDirectory = process.env.PI_AGENT_DIR;
const originalHome = process.env.PI_HOME;

afterEach(() => {
	process.env.PI_AGENT_DIR = originalAgentDirectory;
	process.env.PI_HOME = originalHome;
});

describe("resolveAgentDirectory", () => {
	test("uses PI_HOME when PI_AGENT_DIR is not set", () => {
		process.env.PI_HOME = "/tmp/home";
		delete process.env.PI_AGENT_DIR;

		expect(resolveAgentDirectory()).toBe(join("/tmp/home", ".pi", "agent"));
	});

	test("prefers PI_AGENT_DIR", () => {
		process.env.PI_AGENT_DIR = "/custom/agent";
		process.env.PI_HOME = "/tmp/home";

		expect(resolveAgentDirectory()).toBe(join("/custom", "agent"));
	});
});

describe("resolveSettingsPath", () => {
	test("maps the plugin identifier to a nested settings.json", () => {
		process.env.PI_HOME = "/tmp/home";
		delete process.env.PI_AGENT_DIR;

		const path = Effect.runSync(resolveSettingsPath("@ceo.paludetto/pi-prompt"));

		expect(path).toBe(join("/tmp/home", ".pi", "agent", "settings", "@ceo.paludetto", "pi-prompt", "settings.json"));
	});

	test("honours PI_AGENT_DIR", () => {
		process.env.PI_AGENT_DIR = "/custom/agent";

		expect(resolveSettingsDirectory()).toBe(join("/custom", "agent", "settings"));
	});

	test("rejects traversal identifiers", async () => {
		const error = await Effect.runPromise(Effect.flip(resolveSettingsPath("../../etc/passwd")));

		expect(error._tag).toBe("InvalidPluginNameError");
		expect(error.message).toContain("must not traverse directories");
	});
});

describe("normalizePluginName", () => {
	test("trims and joins the identifier segments", () => {
		expect(Effect.runSync(normalizePluginName("  @scope//name  "))).toBe("@scope/name");
	});

	test("rejects empty identifiers", async () => {
		const error = await Effect.runPromise(Effect.flip(normalizePluginName("   ")));

		expect(error.reason).toBe("it is empty");
	});

	test("rejects absolute identifiers", async () => {
		const error = await Effect.runPromise(Effect.flip(normalizePluginName("/etc/passwd")));

		expect(error.reason).toBe("it must be a relative identifier");
	});

	test("rejects identifiers with a null byte", async () => {
		const error = await Effect.runPromise(Effect.flip(normalizePluginName("name\0x")));

		expect(error.reason).toBe("it must be a relative identifier");
	});
});
