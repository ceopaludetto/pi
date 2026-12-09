import { mkdirSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

import { defineSettings, loadSettings } from "../src";

const PLUGIN = "@ceo.paludetto/pi-prompt";

const schema = Schema.Struct({
	symbol: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed("π"))),
	color: Schema.optionalKey(Schema.String),
});

let agentDirectory: string;
const originalAgentDirectory = process.env.PI_AGENT_DIR;

beforeEach(async () => {
	agentDirectory = await mkdtemp(join(tmpdir(), "pi-settings-"));
	process.env.PI_AGENT_DIR = agentDirectory;
});

afterEach(async () => {
	process.env.PI_AGENT_DIR = originalAgentDirectory;
	await rm(agentDirectory, { recursive: true, force: true });
});

function settingsPath(): string {
	return join(agentDirectory, "settings", "@ceo.paludetto", "pi-prompt", "settings.json");
}

async function seed(content: string): Promise<void> {
	const path = settingsPath();
	mkdirSync(dirname(path), { recursive: true });
	await writeFile(path, content, "utf8");
}

describe("defineSettings", () => {
	test("exposes the plugin and its settings path", async () => {
		const settings = defineSettings(PLUGIN, schema);

		expect(settings.plugin).toBe(PLUGIN);
		expect(await Effect.runPromise(settings.path)).toBe(settingsPath());
	});

	test("fails the path with InvalidPluginNameError for an unsafe plugin", async () => {
		const error = await Effect.runPromise(Effect.flip(defineSettings("../escape", schema).load));

		expect(error._tag).toBe("InvalidPluginNameError");
	});

	test("loads and validates an existing settings file", async () => {
		await seed(JSON.stringify({ symbol: ">", color: "cyan" }));

		const value = await Effect.runPromise(defineSettings(PLUGIN, schema).load);

		expect(value).toEqual({ symbol: ">", color: "cyan" });
	});

	test("fails with SettingsNotFoundError when no file exists", async () => {
		const error = await Effect.runPromise(Effect.flip(loadSettings(PLUGIN, schema)));

		expect(error._tag).toBe("SettingsNotFoundError");
	});

	test("applies schema defaults when defaults option is provided", async () => {
		const value = await Effect.runPromise(loadSettings(PLUGIN, schema, { defaults: {} }));

		expect(value).toEqual({ symbol: "π" });
	});

	test("fails with SettingsParseError on invalid JSON", async () => {
		await seed("{ not json");

		const error = await Effect.runPromise(Effect.flip(loadSettings(PLUGIN, schema)));

		expect(error._tag).toBe("SettingsParseError");
	});

	test("fails with SettingsValidationError on schema mismatch", async () => {
		await seed(JSON.stringify({ symbol: 42 }));

		const error = await Effect.runPromise(Effect.flip(loadSettings(PLUGIN, schema)));

		expect(error).toMatchObject({ _tag: "SettingsValidationError", issues: [{ path: ["symbol"] }] });
		expect(error.message).toContain(settingsPath());
	});

	test("reports every failing field", async () => {
		const strict = Schema.Struct({ symbol: Schema.String, padding: Schema.Number });
		await seed(JSON.stringify({ symbol: 1, padding: "x" }));

		const error = await Effect.runPromise(Effect.flip(loadSettings(PLUGIN, strict)));

		expect(error).toMatchObject({ issues: [{ path: ["symbol"] }, { path: ["padding"] }] });
	});

	test("fails with SettingsIoError when the settings path is a directory", async () => {
		mkdirSync(settingsPath(), { recursive: true });

		const error = await Effect.runPromise(Effect.flip(loadSettings(PLUGIN, schema)));

		expect(error._tag).toBe("SettingsIoError");
		expect(error).toMatchObject({ operation: "read" });
	});

	test("loadOr returns the fallback on failure", async () => {
		const value = await Effect.runPromise(defineSettings(PLUGIN, schema).loadOr({ symbol: "fallback" }));

		expect(value).toEqual({ symbol: "fallback" });
	});

	test("loadOr returns the stored settings on success", async () => {
		await seed(JSON.stringify({ symbol: ">" }));

		const value = await Effect.runPromise(defineSettings(PLUGIN, schema).loadOr({ symbol: "fallback" }));

		expect(value).toEqual({ symbol: ">" });
	});

	test("save writes validated settings and creates directories", async () => {
		const settings = defineSettings(PLUGIN, schema);

		const saved = await Effect.runPromise(settings.save({ symbol: "$" }));
		expect(saved).toEqual({ symbol: "$" });

		expect(JSON.parse(await readFile(settingsPath(), "utf8"))).toEqual({ symbol: "$" });
		expect(await Effect.runPromise(settings.load)).toEqual({ symbol: "$" });
	});

	test("save rejects invalid input", async () => {
		const error = await Effect.runPromise(
			Effect.flip(defineSettings(PLUGIN, schema).save({ symbol: 1 } as never)),
		);

		expect(error._tag).toBe("SettingsValidationError");
	});

	test("save fails with SettingsIoError when the path cannot be written", async () => {
		await writeFile(join(agentDirectory, "settings"), "not a directory", "utf8");

		const error = await Effect.runPromise(Effect.flip(defineSettings(PLUGIN, schema).save({ symbol: "$" })));

		expect(error).toMatchObject({ _tag: "SettingsIoError", operation: "write" });
	});
});
