import type { SearchPlan } from "~/utilities/session-file";
import type { FileHandle } from "node:fs/promises";

import { Buffer } from "node:buffer";
import { open, readdir, stat } from "node:fs/promises";
import { join } from "node:path";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";

import { SessionNotFound, SessionUnreadable } from "~/configuration/errors";
import { isSessionFile } from "~/utilities/session-file";

/** The end of a session file, and whether it is all of the file. */
export type SessionTail = {
	readonly text: string;
	readonly isWhole: boolean;
};

function codeOf(cause: unknown): string | undefined {
	return Predicate.isObject(cause) && "code" in cause && Predicate.isString(cause.code) ? cause.code : undefined;
}

function unreadable(path: string) {
	return (cause: unknown) =>
		new SessionUnreadable({
			path,
			reason: cause instanceof Error ? cause.message : String(cause),
			code: codeOf(cause),
		});
}

const MISSING_CODES: readonly (string | undefined)[] = ["ENOENT", "ENOTDIR"];

/** The entries of `directory`, none when it does not exist. */
function entriesOf(directory: string) {
	return Effect.tryPromise({
		try: () => readdir(directory, { withFileTypes: true }),
		catch: unreadable(directory),
	}).pipe(
		Effect.catchIf(
			(error) => MISSING_CODES.includes(error.code),
			() => Effect.succeed([]),
		),
	);
}

/** The files of session `identifier` in `directory`. */
function matchesIn(directory: string, identifier: string) {
	return Effect.map(entriesOf(directory), (entries) =>
		entries.flatMap((entry) =>
			entry.isFile() && isSessionFile(entry.name, identifier) ? [join(directory, entry.name)] : [],
		));
}

/** The files of session `identifier` in the subdirectories of `root`. */
function matchesUnder(root: string, identifier: string) {
	return Effect.flatMap(entriesOf(root), (entries) =>
		Effect.map(
			Effect.forEach(
				entries.filter((entry) => entry.isDirectory()),
				(entry) => matchesIn(join(root, entry.name), identifier),
			),
			(found) => found.flat(),
		));
}

const find = Effect.fn("rex.session-files.find")(function* (plan: SearchPlan) {
	const identifier = plan.identifier;

	if (plan.file !== undefined) {
		const file = plan.file;

		return yield* Effect.tryPromise({ try: () => stat(file), catch: unreadable(file) }).pipe(
			Effect.as(file),
			Effect.catchIf(
				(error) => MISSING_CODES.includes(error.code),
				() => Effect.fail(new SessionNotFound({ session: identifier, searched: [file], matches: [] })),
			),
		);
	}

	const searched: string[] = [];

	for (const directory of plan.directories) {
		searched.push(directory);

		const matches = yield* matchesIn(directory, identifier);

		if (matches.length === 1 && matches[0] !== undefined)
			return matches[0];

		if (matches.length > 1)
			return yield* new SessionNotFound({ session: identifier, searched, matches });
	}

	if (plan.root !== undefined) {
		searched.push(`${plan.root}/*`);

		const matches = yield* matchesUnder(plan.root, identifier);

		if (matches.length === 1 && matches[0] !== undefined)
			return matches[0];

		if (matches.length > 1)
			return yield* new SessionNotFound({ session: identifier, searched, matches });
	}

	return yield* new SessionNotFound({ session: identifier, searched, matches: [] });
});

function tail(file: string, bytes: number) {
	return Effect.acquireUseRelease(
		Effect.tryPromise({ try: () => open(file, "r"), catch: unreadable(file) }),
		(handle: FileHandle) =>
			Effect.tryPromise({
				try: async (): Promise<SessionTail> => {
					const { size } = await handle.stat();
					const length = Math.min(size, bytes);
					const buffer = Buffer.alloc(length);

					await handle.read(buffer, 0, length, size - length);

					return { text: buffer.toString("utf8"), isWhole: size <= bytes };
				},
				catch: unreadable(file),
			}),
		(handle) => Effect.ignore(Effect.tryPromise(() => handle.close())),
	);
}

/** Reads the session files of the agents in the panes. The seam tests replace. */
export class SessionFiles extends Context.Service<SessionFiles, {
	/** The one file `plan` leads to. Fails when there is none, or several: it never picks the newest file. */
	readonly find: (plan: SearchPlan) => Effect.Effect<string, SessionNotFound | SessionUnreadable>;
	/** The last `bytes` of `file`, or all of it when it is not longer. */
	readonly tail: (file: string, bytes: number) => Effect.Effect<SessionTail, SessionUnreadable>;
}>()("rex/SessionFiles") {
	/** The files on this machine. */
	public static readonly local = SessionFiles.of({ find, tail });

	public static readonly layer = Layer.succeed(SessionFiles, SessionFiles.local);
}
