import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import StarshipExtension from "../src";

function fake<Type>(partial: Partial<Type>): Type {
	return partial as Type;
}

const originalAgentDirectory = process.env.PI_AGENT_DIR;
const originalPath = process.env.PATH;
let agentDirectory: string;

beforeEach(async () => {
	agentDirectory = await mkdtemp(join(tmpdir(), "pi-starship-index-"));
	process.env.PI_AGENT_DIR = agentDirectory;
	process.env.PATH = agentDirectory;
});

afterEach(async () => {
	process.env.PI_AGENT_DIR = originalAgentDirectory;
	process.env.PATH = originalPath;
	await rm(agentDirectory, { recursive: true, force: true });
});

async function seed(content: string): Promise<void> {
	const directory = join(agentDirectory, "settings", "@ceo.paludetto", "pi-starship");
	await mkdir(directory, { recursive: true });
	await writeFile(join(directory, "settings.json"), content, "utf8");
}

async function startSession() {
	const on = vi.fn();
	const pi = fake<ExtensionAPI>({ getThinkingLevel: () => "off", on });

	const notify = vi.fn();
	const setFooter = vi.fn();
	const setWorkingVisible = vi.fn();
	const context = fake<ExtensionContext>({
		cwd: tmpdir(),
		ui: fake<ExtensionContext["ui"]>({ notify, setFooter, setWorkingVisible }),
	});

	StarshipExtension(pi);
	await on.mock.calls.find(([name]) => name === "session_start")?.[1]({ type: "session_start" }, context);

	return { notify, setFooter, setWorkingVisible };
}

describe("StarshipExtension", () => {
	test("installs the footer without a warning when the settings file is missing", async () => {
		const { notify, setFooter } = await startSession();

		expect(notify).not.toHaveBeenCalled();
		expect(setFooter).toHaveBeenCalledOnce();
	});

	test("installs the footer without a warning for a valid layout", async () => {
		await seed(JSON.stringify({ left: [], right: ["model"] }));

		const { notify, setFooter } = await startSession();

		expect(notify).not.toHaveBeenCalled();
		expect(setFooter).toHaveBeenCalledOnce();
	});

	test("warns and keeps the footer with the default layout when the settings are invalid", async () => {
		await seed(JSON.stringify({ right: ["mcp"] }));

		const { notify, setFooter } = await startSession();

		expect(notify).toHaveBeenCalledWith(expect.stringContaining("pi-starship uses its default layout"), "warning");
		expect(setFooter).toHaveBeenCalledOnce();
	});

	test("hides pi's working row when the layout has the working module", async () => {
		await seed(JSON.stringify({ left: ["working"] }));

		const { setWorkingVisible } = await startSession();

		expect(setWorkingVisible).toHaveBeenCalledWith(false);
	});

	test("keeps pi's working row without the working module", async () => {
		const { setWorkingVisible } = await startSession();

		expect(setWorkingVisible).not.toHaveBeenCalled();
	});

	test("warns when the settings file is not valid JSON", async () => {
		await seed("{ not json");

		const { notify } = await startSession();

		expect(notify).toHaveBeenCalledWith(expect.stringContaining("Invalid JSON"), "warning");
	});
});
