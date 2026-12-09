import type { TerminalEnvironment } from "./types";

import { homedir } from "node:os";
import { join } from "node:path";

import { INHERITED_ENVIRONMENT_NAMES } from "~/configuration/settings";

/**
 * Pi is in Rex when REX_BLOCK is set. Current Rex sets only REX_BLOCK; the CLI takes a block id wherever a session
 * goes and uses the session holding it, so the block stands in for REX_SESSION when that is unset.
 */
export function environmentFrom(environment: NodeJS.ProcessEnv): TerminalEnvironment {
	const block = environment.REX_BLOCK;
	const session = environment.REX_SESSION;

	const here = block === undefined || block === ""
		? undefined
		: { session: session === undefined || session === "" ? block : session, block };

	const inherited = Object.fromEntries(
		INHERITED_ENVIRONMENT_NAMES.flatMap((name) => {
			const value = environment[name];

			return value === undefined || value === "" ? [] : [[name, value] as const];
		}),
	);

	const sessions = {
		agentDirectory: environment.PI_CODING_AGENT_DIR || join(environment.HOME || homedir(), ".pi", "agent"),
		sessionDirectory: environment.PI_CODING_AGENT_SESSION_DIR || undefined,
	};

	return { here, shell: environment.SHELL || "/bin/zsh", inherited, sessions };
}

/** Runs `$REX_BIN_DIR/rex` when set (Rex terminals set it; PATH may lack rex), else `rex` on PATH. */
export function rexBinaryFrom(environment: NodeJS.ProcessEnv): string {
	const directory = environment.REX_BIN_DIR;

	return directory === undefined || directory === "" ? "rex" : join(directory, "rex");
}
