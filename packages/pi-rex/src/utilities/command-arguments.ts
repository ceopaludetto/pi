import type { Here, Inherited, Input, OpenRequest } from "./types";

import { absurd } from "effect/Function";

import { FLOAT_BOUNDS, SHELL_FLAVOR } from "~/configuration/settings";

const DEVENV_HOOK_VARIABLE = "_DEVENV_HOOK_ACTIVATED";

/**
 * Arguments for `open`. A command runs in `shell` and the terminal stays open after it exits.
 * Tabs and splits use `rex run`; a float, which `rex run` cannot make, calls `session.new_layer` over `window`
 * (Pi's, from `windowOf`), or over the active window when that is undefined.
 * Both print JSON with `block_ids`, which `openedBlock` reads.
 *
 * With `devenvActivated`, devenv's shell hook would start `devenv shell` in `request.cwd` and swallow a command.
 * A command then runs as `devenv shell -- <shell> -c <command>`, and `_DEVENV_HOOK_ACTIVATED` is set to the
 * directory so the hook skips it. A plain shell is left to the hook.
 */
export function openArguments(
	request: OpenRequest,
	here: Here,
	shell: string,
	window: string | undefined,
	inherited: Inherited = {},
	devenvActivated = false,
): readonly string[] {
	const { program } = request;
	const wrapped = devenvActivated && program.kind === "Command";
	const variables = Object.entries(wrapped ? { ...inherited, [DEVENV_HOOK_VARIABLE]: request.cwd } : inherited);
	const prefix = wrapped ? ["devenv", "shell", "--"] : [];

	switch (request.placement) {
		case "float": {
			// JSON.stringify drops undefined properties, so an absent window or environment leaves no key behind.
			const environment = variables.length === 0 ? undefined : Object.fromEntries(variables);

			const options = program.kind === "Shell"
				? { cwd: request.cwd, command: [shell], env: environment }
				: {
						env: environment,
						cwd: request.cwd,
						command: [...prefix, shell, "-c", program.command],
						interactive: true,
						exit: { on_completion: false },
					};

			const call = {
				window_id: window,
				bounds: FLOAT_BOUNDS,
				focus: request.focus,
				layout: { block: { flavor: SHELL_FLAVOR, label: request.label, options } },
			};

			return ["api", "call", "-s", here.session, "session.new_layer", JSON.stringify(call)];
		}

		case "tab":
		case "right":
		case "below": {
			const where = request.placement === "tab"
				? ["-s", here.session]
				: ["--split", request.placement, "-b", here.block];

			const run = program.kind === "Shell"
				? ["--", shell]
				: ["--interactive", "--keep-open", "--", ...prefix, shell, "-c", program.command];

			const environmentArguments = variables.flatMap(([name, value]) => ["--env", `${name}=${value}`]);

			return [
				"run",
				"--json",
				`--focus=${request.focus}`,
				"--label",
				request.label,
				"-c",
				request.cwd,
				...environmentArguments,
				...where,
				...run,
			];
		}

		default:
			return absurd(request.placement);
	}
}

/** `rex api call` arguments for the session view `windowOf` reads. */
export function viewArguments(here: Here): readonly string[] {
	return ["api", "call", "-s", here.session, "session.view"];
}

/**
 * `rex capture` arguments. `block` must be a resolved, non-empty block id: the CLI reads an empty `-b` as
 * "the focused block", which may be the user's.
 */
export function captureArguments(block: string): readonly string[] {
	return ["capture", "-b", block, "--trim", "--unwrap"];
}

/** `rex send` or `rex send-key` arguments; `--` keeps text starting with "-" from reading as a flag. */
export function sendArguments(block: string, input: Input): readonly string[] {
	return input.kind === "Text"
		? ["send", "-b", block, "--", input.text]
		: ["send-key", "-b", block, "--", ...input.keys];
}

/** `rex window rename` arguments: the tab `window` of `session` is named `label`. */
export function windowRenameArguments(session: string, window: string, label: string): readonly string[] {
	return ["window", "rename", "-s", session, window, label];
}

/** `rex window close` arguments: closes the tab `window` of `session` with the panes in it. */
export function windowCloseArguments(session: string, window: string): readonly string[] {
	return ["window", "close", "-s", session, window];
}

/** `rex move` arguments: `block` goes to the `placement` side of `anchor`. Both are block ids, never labels. */
export function moveArguments(session: string, block: string, placement: "right" | "below", anchor: string) {
	return ["move", "-s", session, block, placement, anchor] as const;
}

export function closeArguments(block: string): readonly string[] {
	return ["block", "close", block];
}

export function renameArguments(block: string, label: string): readonly string[] {
	return ["block", "rename", block, label];
}

export function focusArguments(block: string): readonly string[] {
	return ["focus", block];
}

export function listArguments(here: Here): readonly string[] {
	return ["block", "ls", "-s", here.session, "--json"];
}

/** `rex block call` arguments for a terminal method that takes no arguments. */
export function callArguments(
	block: string,
	method: "program_status" | "process" | "ports" | "program_resume_records",
): readonly string[] {
	return ["block", "call", "-b", block, method];
}
