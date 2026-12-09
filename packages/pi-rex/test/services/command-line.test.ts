import type { ExecResult } from "@earendil-works/pi-coding-agent";
import type { RexFailed } from "~/configuration/errors";

import { assert, describe, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";

import { RexCommandLine } from "~/services/command-line";

function fakePi(execution: ExecResult | Error) {
	const calls: { command: string; commandArguments: readonly string[] }[] = [];

	return {
		calls,
		pi: {
			exec: async (command: string, commandArguments: string[]) => {
				calls.push({ command, commandArguments });

				if (execution instanceof Error)
					throw execution;

				return execution;
			},
		},
	};
}

function failureOf<Success>(exit: Exit.Exit<Success, RexFailed>): RexFailed {
	if (Exit.isSuccess(exit))
		throw new Error("succeeded");

	return Option.getOrThrowWith(Cause.findErrorOption(exit.cause), () => new Error("not a typed failure"));
}

describe("RexCommandLine.fromPi", () => {
	it.effect("runs the binary with the arguments and yields standard output", () =>
		Effect.gen(function* () {
			const { calls, pi } = fakePi({ stdout: "out", stderr: "", code: 0, killed: false });
			const output = yield* RexCommandLine.fromPi(pi, "/opt/rex/bin/rex").run(["block", "ls"]);

			assert.strictEqual(output, "out");
			assert.deepStrictEqual(calls, [{ command: "/opt/rex/bin/rex", commandArguments: ["block", "ls"] }]);
		}));

	it.effect("fails with the exit code and standard error on a nonzero exit", () =>
		Effect.gen(function* () {
			const { pi } = fakePi({ stdout: "", stderr: "not found\n", code: 3, killed: false });
			const error = failureOf(yield* Effect.exit(RexCommandLine.fromPi(pi, "rex").run(["focus", "block:x"])));

			assert.strictEqual(error.code, 3);
			assert.strictEqual(error.message, "rex focus block:x exited 3: not found");
		}));

	it.effect("says a killed call stopped after the timeout or an abort", () =>
		Effect.gen(function* () {
			const { pi } = fakePi({ stdout: "", stderr: "", code: 0, killed: true });
			const error = failureOf(yield* Effect.exit(RexCommandLine.fromPi(pi, "rex").run(["capture"])));

			assert.strictEqual(error.message, "rex capture stopped after 15 s or by an abort: (no stderr)");
		}));

	it.effect("turns a rejected exec into a failure instead of throwing", () =>
		Effect.gen(function* () {
			const { pi } = fakePi(new Error("spawn rex ENOENT"));
			const error = failureOf(yield* Effect.exit(RexCommandLine.fromPi(pi, "rex").run(["capture"])));

			assert.include(error.message, "spawn rex ENOENT");
		}));
});
