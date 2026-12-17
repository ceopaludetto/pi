import type { OpenRequest } from "~/utilities/types";

import { assert, describe, it } from "@effect/vitest";

import {
	callArguments,
	captureArguments,
	moveArguments,
	openArguments,
	sendArguments,
	windowCloseArguments,
	windowRenameArguments,
} from "~/utilities/command-arguments";

const here = { session: "session:s", block: "block:pi" };

const tabRequest: OpenRequest = {
	kind: "Open",
	program: { kind: "Command", command: "pnpm dev" },
	cwd: "/repo",
	label: "dev",
	placement: "tab",
	focus: false,
};

describe("openArguments", () => {
	it("opens a tab in Pi's session, a split beside Pi's block", () => {
		assert.deepStrictEqual(openArguments(tabRequest, here, "/bin/zsh", undefined), [
			"run",
			"--json",
			"--focus=false",
			"--label",
			"dev",
			"-c",
			"/repo",
			"-s",
			"session:s",
			"--interactive",
			"--keep-open",
			"--",
			"/bin/zsh",
			"-c",
			"pnpm dev",
		]);

		assert.includeMembers([...openArguments({ ...tabRequest, placement: "below" }, here, "/bin/zsh", undefined)], [
			"--split",
			"below",
			"-b",
			"block:pi",
		]);
	});

	it("floats over the given window through session.new_layer, keeping a command's terminal open", () => {
		const request: OpenRequest = { ...tabRequest, program: { kind: "Command", command: "htop" }, label: "top" };
		const commandArguments = openArguments({ ...request, placement: "float" }, here, "/bin/zsh", "window:pi");

		assert.deepStrictEqual(commandArguments.slice(0, 5), ["api", "call", "-s", "session:s", "session.new_layer"]);

		assert.deepStrictEqual(JSON.parse(commandArguments[5] ?? ""), {
			window_id: "window:pi",
			bounds: [0.1, 0.1, 0.8, 0.8],
			focus: false,
			layout: {
				block: {
					flavor: "com.superlogical.terminal.shell",
					label: "top",
					options: {
						cwd: "/repo",
						command: ["/bin/zsh", "-c", "htop"],
						interactive: true,
						exit: { on_completion: false },
					},
				},
			},
		});

		// Without a window, the server picks the active one.
		const shell: OpenRequest = { ...tabRequest, program: { kind: "Shell" }, placement: "float" };

		assert.notProperty(JSON.parse(openArguments(shell, here, "/bin/zsh", undefined)[5] ?? ""), "window_id");
	});

	it("never lets text read as a flag", () => {
		assert.deepStrictEqual(sendArguments("block:b", { kind: "Text", text: "-rf" }), [
			"send",
			"-b",
			"block:b",
			"--",
			"-rf",
		]);

		assert.deepStrictEqual(sendArguments("block:b", { kind: "Keys", keys: ["ctrl+c"] }), [
			"send-key",
			"-b",
			"block:b",
			"--",
			"ctrl+c",
		]);
	});

	it("renames a tab of the session by its window", () => {
		assert.deepStrictEqual(windowRenameArguments("session:s", "window:w", "Wave 1"), [
			"window",
			"rename",
			"-s",
			"session:s",
			"window:w",
			"Wave 1",
		]);
	});

	it("moves a block next to an anchor by id, and closes a tab by its window", () => {
		assert.deepStrictEqual(moveArguments("session:s", "block:a", "below", "block:b"), [
			"move",
			"-s",
			"session:s",
			"block:a",
			"below",
			"block:b",
		]);

		assert.deepStrictEqual(windowCloseArguments("session:s", "window:w"), [
			"window",
			"close",
			"-s",
			"session:s",
			"window:w",
		]);
	});

	it("always names the block it captures", () => {
		assert.deepStrictEqual(captureArguments("block:b").slice(0, 3), ["capture", "-b", "block:b"]);
	});
});

describe("callArguments", () => {
	it("calls a terminal method on one block", () => {
		assert.deepStrictEqual(callArguments("block:b", "program_resume_records"), [
			"block",
			"call",
			"-b",
			"block:b",
			"program_resume_records",
		]);
	});
});

describe("open passes Pi's configuration directory on", () => {
	it("as --env for a tab or split, and as options.env for a float", () => {
		const program = { kind: "Command", command: "pi" } as const;
		const request: OpenRequest = { ...tabRequest, program, label: "a", placement: "right" };
		const inherited = { PI_CODING_AGENT_DIR: "/demo/agent" };
		const run = openArguments(request, here, "/bin/zsh", undefined, inherited);
		const floating = openArguments({ ...request, placement: "float" }, here, "/bin/zsh", undefined, inherited);
		const float = JSON.parse(floating[5] ?? "");

		assert.deepStrictEqual(run.slice(run.indexOf("--env"), run.indexOf("--env") + 2), [
			"--env",
			"PI_CODING_AGENT_DIR=/demo/agent",
		]);

		assert.deepStrictEqual(float.layout.block.options.env, inherited);
		assert.notInclude([...openArguments(request, here, "/bin/zsh", undefined)], "--env");
	});
});

describe("open inside a directory where the devenv hook activates", () => {
	const command = { kind: "Command", command: "pi 'go'" } as const;

	it("wraps a command for a tab or split and sets the hook variable to the directory", () => {
		const commandArguments = openArguments(tabRequest, here, "/bin/zsh", undefined, {}, true);

		assert.deepStrictEqual(commandArguments, [
			"run",
			"--json",
			"--focus=false",
			"--label",
			"dev",
			"-c",
			"/repo",
			"--env",
			"_DEVENV_HOOK_ACTIVATED=/repo",
			"-s",
			"session:s",
			"--interactive",
			"--keep-open",
			"--",
			"devenv",
			"shell",
			"--",
			"/bin/zsh",
			"-c",
			"pnpm dev",
		]);

		const request: OpenRequest = { ...tabRequest, program: command, placement: "right" };
		const split = openArguments(request, here, "/bin/zsh", undefined, {}, true);

		assert.deepStrictEqual(split.slice(-6), ["devenv", "shell", "--", "/bin/zsh", "-c", "pi 'go'"]);
	});

	it("keeps inherited variables next to the hook variable", () => {
		const inherited = { PI_CODING_AGENT_DIR: "/a" };
		const commandArguments = openArguments(tabRequest, here, "/bin/zsh", undefined, inherited, true);

		assert.includeMembers([...commandArguments], ["PI_CODING_AGENT_DIR=/a", "_DEVENV_HOOK_ACTIVATED=/repo"]);
	});

	it("wraps a command in a float and sets options.env", () => {
		const request: OpenRequest = { ...tabRequest, placement: "float" };
		const float = JSON.parse(openArguments(request, here, "/bin/zsh", undefined, {}, true)[5] ?? "");

		assert.deepStrictEqual(float.layout.block.options.command, ["devenv", "shell", "--", "/bin/zsh", "-c", "pnpm dev"]);
		assert.deepStrictEqual(float.layout.block.options.env, { _DEVENV_HOOK_ACTIVATED: "/repo" });
	});

	it("leaves a plain shell alone, in a tab and in a float", () => {
		const shell: OpenRequest = { ...tabRequest, program: { kind: "Shell" } };

		assert.deepStrictEqual(
			openArguments(shell, here, "/bin/zsh", undefined, {}, true),
			openArguments(shell, here, "/bin/zsh", undefined),
		);

		assert.deepStrictEqual(
			openArguments({ ...shell, placement: "float" }, here, "/bin/zsh", undefined, {}, true),
			openArguments({ ...shell, placement: "float" }, here, "/bin/zsh", undefined),
		);
	});

	it("changes nothing when the hook does not activate", () => {
		assert.deepStrictEqual(
			openArguments(tabRequest, here, "/bin/zsh", undefined, {}, false),
			openArguments(tabRequest, here, "/bin/zsh", undefined),
		);

		assert.notInclude([...openArguments(tabRequest, here, "/bin/zsh", undefined)], "devenv");
	});
});
