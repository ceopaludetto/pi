import type { SessionFiles } from "./session-files";
import type { LastReply, ResumeCommand, SessionStorage } from "~/utilities/types";

import * as Effect from "effect/Effect";

import { NoReplyYet } from "~/configuration/errors";
import { REPLY_READ_BYTES, REPLY_READ_GROWTH } from "~/configuration/settings";
import { identifierOf, lastReplyOf, searchPlanOf } from "~/utilities/session-file";

/** The last reply of an agent, and the session file it came from. */
export type FoundReply = {
	readonly file: string;
	readonly session: string;
	readonly reply: LastReply;
};

/**
 * The last reply of the agent whose session `command` names. `workingDirectory` is where its Pi runs, which says
 * which directory of `storage` holds the session. The file is read from its end, a larger part each time, until a
 * reply turns up or the whole file has been read.
 */
export const lastReply = Effect.fn("rex.last-reply")(function* (
	files: SessionFiles["Service"],
	storage: SessionStorage,
	label: string,
	command: ResumeCommand,
	workingDirectory: string | undefined,
) {
	const file = yield* files.find(searchPlanOf(command, storage, workingDirectory));

	let bytes = REPLY_READ_BYTES;

	while (true) {
		const tail = yield* files.tail(file, bytes);
		const reply = lastReplyOf(tail.text, tail.isWhole);

		if (reply !== undefined)
			return { file, session: identifierOf(file) ?? command.session, reply } satisfies FoundReply;

		if (tail.isWhole)
			return yield* new NoReplyYet({ label, file });

		bytes *= REPLY_READ_GROWTH;
	}
});
