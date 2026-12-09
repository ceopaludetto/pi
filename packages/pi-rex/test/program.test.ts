import type { ExtensionAPI, ExtensionCommandContext, ExtensionToolContext } from "@earendil-works/pi-coding-agent";

import { assert, describe, it } from "@effect/vitest";
import { vi } from "vite-plus/test";

import { fake } from "./support/fake";
import program from "~/program";

type Execution = { stdout: string; stderr: string; code: number; killed: boolean };

/** A rex CLI that answers the calls a pane read and a watch make; the pane's agent never settles. */
const exec = vi.fn(async (_binary: string, commandArguments: string[]): Promise<Execution> => {
	const [command = "", sub = ""] = commandArguments;
	const succeed = (stdout: string): Execution => ({ stdout, stderr: "", code: 0, killed: false });

	if (command === "capture")
		return succeed("one\ntwo\n");

	if (command === "block" && sub === "ls") {
		return succeed(JSON.stringify({
			blocks: [{ block_id: "block:abc", label: "agent", creator_name: "com.superlogical.terminal" }],
		}));
	}

	if (commandArguments[4] === "program_status")
		return succeed(`{"records":[{"state":"working","updated_at":"2026-01-01T00:00:00Z","app":"pi"}]}`);

	return succeed("");
});

const sendMessage = vi.fn();
const pi = fake<ExtensionAPI>({ exec, sendMessage });

const toolContext = fake<ExtensionToolContext>({ cwd: "/repo", hasUI: false });

function textOf(result: { content: { type: string; text?: string }[] }) {
	return result.content.map((block) => block.text ?? "").join("");
}

describe("program", () => {
	it("runs the rex tool through the Effect program", async () => {
		const started = program.start(pi);
		const result = await started.tool("rex", { action: "read", block: "block:abc", lines: 1 }, undefined, toolContext);

		assert.strictEqual(textOf(result), "[1 earlier lines omitted]\ntwo");

		await started.dispose();
	});

	it("turns an invalid request into an error whose message is written for the model", async () => {
		const started = program.start(pi);

		const rejection = await started.tool("rex", { action: "close" }, undefined, toolContext).then(
			() => "resolved",
			(error: Error) => error.message,
		);

		assert.strictEqual(rejection, "rex close: block is required: the label given at open, or a block id.");

		await started.dispose();
	});

	it("starts a watch at once, lists it with /background, and cancels it", async () => {
		const started = program.start(pi);
		const notify = vi.fn();
		const commandContext = fake<ExtensionCommandContext>({ ui: { notify } });
		const result = await started.tool("rex", { action: "watch", block: "agent", timeout: 60 }, undefined, toolContext);

		assert.strictEqual(textOf(result), "Watching agent.");

		await started.command("background", "", commandContext);

		assert.match(notify.mock.calls[0]?.[0], /^agent \d+s$/);

		await started.command("background", "cancel agent", commandContext);
		await started.command("background", "", commandContext);

		assert.strictEqual(notify.mock.calls[1]?.[0], "No background watches");

		await started.dispose();
	});
});
