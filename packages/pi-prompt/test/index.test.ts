import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import PromptExtension from "../src";

function fake<Type>(partial: Partial<Type>): Type {
	return partial as Type;
}

const originalAgentDirectory = process.env.PI_AGENT_DIR;
let agentDirectory: string;

beforeEach(async () => {
	agentDirectory = await mkdtemp(join(tmpdir(), "pi-prompt-index-"));
	process.env.PI_AGENT_DIR = agentDirectory;
});

afterEach(async () => {
	process.env.PI_AGENT_DIR = originalAgentDirectory;
	await rm(agentDirectory, { recursive: true, force: true });
});

async function seed(content: string): Promise<void> {
	const directory = join(agentDirectory, "settings", "@ceo.paludetto", "pi-prompt");
	await mkdir(directory, { recursive: true });
	await writeFile(join(directory, "settings.json"), content, "utf8");
}

async function startSession(mode: string) {
	const on = vi.fn();
	const pi = fake<ExtensionAPI>({ on });
	const setEditorComponent = vi.fn();
	const context = fake<ExtensionContext>({
		mode: mode as ExtensionContext["mode"],
		ui: fake<ExtensionContext["ui"]>({ setEditorComponent }),
	});

	PromptExtension(pi);
	await on.mock.calls.find(([name]) => name === "session_start")?.[1]({ type: "session_start" }, context);

	return setEditorComponent;
}

describe("PromptExtension", () => {
	test("installs the editor with the default settings when the file is missing", async () => {
		expect(await startSession("tui")).toHaveBeenCalledOnce();
	});

	test("installs the editor for valid settings", async () => {
		await seed(JSON.stringify({ promptPrefix: "❯", horizontalPadding: 2 }));

		expect(await startSession("tui")).toHaveBeenCalledOnce();
	});

	test("keeps the default editor when the settings are invalid", async () => {
		await seed(JSON.stringify({ horizontalPadding: -1 }));

		expect(await startSession("tui")).not.toHaveBeenCalled();
	});

	test("keeps the default editor when the settings are not valid JSON", async () => {
		await seed("{ not json");

		expect(await startSession("tui")).not.toHaveBeenCalled();
	});

	test("does nothing outside the terminal interface", async () => {
		expect(await startSession("rpc")).not.toHaveBeenCalled();
	});
});
