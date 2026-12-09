import type { LastReply, ResumeCommand, SessionStorage } from "./types";

import { isAbsolute, join } from "node:path";

import * as Predicate from "effect/Predicate";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

const SessionLine = Schema.fromJsonString(Schema.Struct({
	type: Schema.String,
	timestamp: Schema.optional(Schema.String),
	message: Schema.optional(Schema.Struct({
		role: Schema.String,
		content: Schema.optional(Schema.Union([
			Schema.String,
			Schema.Array(Schema.Struct({ type: Schema.optional(Schema.String), text: Schema.optional(Schema.String) })),
		])),
		stopReason: Schema.optional(Schema.String),
		errorMessage: Schema.optional(Schema.String),
	})),
}));

const decodeSessionLine = Schema.decodeUnknownResult(SessionLine);

/**
 * The words of the command Pi reports for resuming its session (`pi [--agent-dir D] [--session-dir D] --session S`,
 * then the restriction flags it was started with, which are skipped). Fails when it names no session.
 */
export function parseResumeCommand(command: readonly string[]): Result.Result<ResumeCommand, string> {
	const options = new Map<string, string>();

	for (let index = 1; index < command.length; index += 1) {
		const word = command[index] ?? "";

		if (word !== "--session" && word !== "--agent-dir" && word !== "--session-dir")
			continue;

		const value = command[index + 1];

		if (value === undefined)
			return Result.fail(`${word} has no value in ${command.join(" ")}`);

		options.set(word, value);
		index += 1;
	}

	const session = options.get("--session");

	if (session === undefined || session === "")
		return Result.fail(`${command.join(" ")} names no session`);

	return Result.succeed({
		session,
		agentDirectory: options.get("--agent-dir"),
		sessionDirectory: options.get("--session-dir"),
	});
}

/** The directory Pi names after a working directory: no leading separator, `/`, `\\` and `:` as `-`, in `--`. */
export function directoryNameOf(workingDirectory: string): string {
	return `--${workingDirectory.replace(/^[/\\]/, "").replaceAll(/[/\\:]/g, "-")}--`;
}

/** Where the session files of a resume command are looked for. */
export type SearchPlan = {
	/** The id of the session. */
	readonly identifier: string;
	/** The session file, when the command names it by path. */
	readonly file: string | undefined;
	/** The directories Pi would keep the session in, in order; the first one that holds it wins. */
	readonly directories: readonly string[];
	/** The directory whose subdirectories are all searched when none of the directories above holds the session. */
	readonly root: string | undefined;
};

/** Where the session `command` names lives, from the command, the pane's working directory and Pi's storage. */
export function searchPlanOf(
	command: ResumeCommand,
	storage: SessionStorage,
	workingDirectory: string | undefined,
): SearchPlan {
	if (isAbsolute(command.session)) {
		return {
			identifier: identifierOf(command.session) ?? command.session,
			file: command.session,
			directories: [],
			root: undefined,
		};
	}

	const name = workingDirectory === undefined ? undefined : directoryNameOf(workingDirectory);
	const customDirectory = command.sessionDirectory ?? storage.sessionDirectory;

	if (customDirectory !== undefined) {
		return {
			identifier: command.session,
			file: undefined,
			directories: name === undefined ? [customDirectory] : [customDirectory, join(customDirectory, name)],
			root: undefined,
		};
	}

	const sessions = join(command.agentDirectory ?? storage.agentDirectory, "sessions");

	return {
		identifier: command.session,
		file: undefined,
		directories: name === undefined ? [] : [join(sessions, name)],
		root: sessions,
	};
}

/** Whether `fileName` is the file of session `identifier`: `<timestamp>_<identifier>.jsonl`. */
export function isSessionFile(fileName: string, identifier: string): boolean {
	return fileName.endsWith(`_${identifier}.jsonl`);
}

/** The session id in the name of a session file, or undefined for a name that does not follow Pi's. */
export function identifierOf(file: string): string | undefined {
	const name = file.slice(file.lastIndexOf("/") + 1);
	const match = /^[^_]+_(.+)\.jsonl$/.exec(name);

	return match?.[1];
}

type Line = ReturnType<typeof decodeSessionLine> extends Result.Result<infer Decoded, unknown> ? Decoded : never;

function textOf(content: NonNullable<Line["message"]>["content"]): string {
	if (content === undefined)
		return "";

	if (Predicate.isString(content))
		return content.trim();

	return content
		.flatMap((block) => block.type === "text" && block.text !== undefined ? [block.text] : [])
		.join("\n")
		.trim();
}

/**
 * The last reply of the agent in `tail`, the end of a session file. It walks the lines from the end and takes the
 * last assistant message with text; a message that holds only tool calls is part of a turn and is skipped. An
 * assistant message that ended in an error or an abort with no text is the reply as a `Failed` one. Lines that do
 * not decode, such as one Pi is still writing, are skipped. When `isWhole` is false the first line may be cut and is
 * dropped. Undefined when the tail holds no reply, which for a part of a file means that more of it should be read.
 */
export function lastReplyOf(tail: string, isWhole: boolean): LastReply | undefined {
	const lines = tail.split("\n");
	const complete = isWhole ? lines : lines.slice(1);
	let promptPending = false;

	for (let index = complete.length - 1; index >= 0; index -= 1) {
		const decoded = decodeSessionLine(complete[index]);

		if (Result.isFailure(decoded) || decoded.success.type !== "message" || decoded.success.message === undefined)
			continue;

		const { message, timestamp } = decoded.success;

		if (message.role === "user") {
			promptPending = true;

			continue;
		}

		if (message.role !== "assistant")
			continue;

		const text = textOf(message.content);

		if (text !== "")
			return { kind: "Text", text, timestamp, stopReason: message.stopReason, promptPending };

		// An older failure under a later prompt says nothing about that prompt.
		if (!promptPending && (message.stopReason === "error" || message.stopReason === "aborted"))
			return { kind: "Failed", stopReason: message.stopReason, errorMessage: message.errorMessage, timestamp };
	}

	return undefined;
}
