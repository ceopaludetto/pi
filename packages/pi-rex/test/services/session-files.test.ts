import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { SessionNotFound, SessionUnreadable } from "~/configuration/errors";
import { SessionFiles } from "~/services/session-files";

/** A directory that exists for the test, then goes. */
const temporaryDirectory = Effect.acquireRelease(
	Effect.promise(() => mkdtemp(join(tmpdir(), "pi-rex-session-files-"))),
	(directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
);

function write(path: string, content = "{}\n") {
	return Effect.promise(async () => {
		await mkdir(join(path, ".."), { recursive: true });
		await writeFile(path, content);
	});
}

function plan(identifier: string, directories: readonly string[], root?: string) {
	return {
		identifier,
		file: undefined,
		directories,
		root,
	};
}

const files = SessionFiles.local;

describe("SessionFiles.find", () => {
	it.effect("finds the one file of a session in the first directory that holds it", () =>
		Effect.scoped(Effect.gen(function* () {
			const root = yield* temporaryDirectory;
			const file = join(root, "--w--", "2026-12-09T22-06-36-425Z_abc.jsonl");

			yield* write(file);
			yield* write(join(root, "--w--", "2026-12-09T22-06-36-425Z_abcd.jsonl"));
			yield* write(join(root, "--other--", "2026-12-09T22-06-36-425Z_abc.jsonl"));

			assert.strictEqual(yield* files.find(plan("abc", [join(root, "--w--")])), file);
		})));

	it.effect("searches every directory under the root when the expected ones do not hold it", () =>
		Effect.scoped(Effect.gen(function* () {
			const root = yield* temporaryDirectory;
			const file = join(root, "--elsewhere--", "2026-12-09T22-06-36-425Z_abc.jsonl");

			yield* write(file);

			assert.strictEqual(yield* files.find(plan("abc", [join(root, "--missing--")], root)), file);
		})));

	it.effect("fails, naming where it looked, when no file matches", () =>
		Effect.scoped(Effect.gen(function* () {
			const root = yield* temporaryDirectory;
			const error = yield* Effect.flip(files.find(plan("abc", [join(root, "--w--")], root)));

			assert.instanceOf(error, SessionNotFound);
			assert.deepStrictEqual(error instanceof SessionNotFound && error.searched, [join(root, "--w--"), `${root}/*`]);
		})));

	it.effect("fails, and never picks the newest, when several files match", () =>
		Effect.scoped(Effect.gen(function* () {
			const root = yield* temporaryDirectory;

			yield* write(join(root, "--a--", "2026-12-09T22-06-36-425Z_abc.jsonl"));
			yield* write(join(root, "--b--", "2026-12-10T22-06-36-425Z_abc.jsonl"));

			const error = yield* Effect.flip(files.find(plan("abc", [], root)));

			assert.instanceOf(error, SessionNotFound);
			assert.strictEqual(error instanceof SessionNotFound && error.matches.length, 2);
		})));

	it.effect("checks that a file named by path exists", () =>
		Effect.scoped(Effect.gen(function* () {
			const root = yield* temporaryDirectory;
			const file = join(root, "2026-12-09T22-06-36-425Z_abc.jsonl");

			yield* write(file);

			assert.strictEqual(yield* files.find({ identifier: "abc", file, directories: [], root: undefined }), file);

			const missing = yield* Effect.flip(
				files.find({ identifier: "abc", file: join(root, "gone.jsonl"), directories: [], root: undefined }),
			);

			assert.instanceOf(missing, SessionNotFound);
		})));
});

describe("SessionFiles.tail", () => {
	it.effect("reads all of a file shorter than the limit, and the end of a longer one", () =>
		Effect.scoped(Effect.gen(function* () {
			const root = yield* temporaryDirectory;
			const file = join(root, "a.jsonl");

			yield* write(file, "first\nsecond\nthird\n");

			assert.deepStrictEqual(yield* files.tail(file, 1000), { text: "first\nsecond\nthird\n", isWhole: true });
			assert.deepStrictEqual(yield* files.tail(file, 6), { text: "third\n", isWhole: false });
			assert.deepStrictEqual(yield* files.tail(file, 18), { text: "irst\nsecond\nthird\n", isWhole: false });
			assert.strictEqual((yield* files.tail(file, 19)).isWhole, true);
		})));

	it.effect("fails for a file that is not there, with its error code", () =>
		Effect.scoped(Effect.gen(function* () {
			const root = yield* temporaryDirectory;
			const error = yield* Effect.flip(files.tail(join(root, "gone.jsonl"), 10));

			assert.instanceOf(error, SessionUnreadable);
			assert.strictEqual(error.code, "ENOENT");
		})));
});
