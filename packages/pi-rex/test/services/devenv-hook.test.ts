import type { ExecResult } from "@earendil-works/pi-coding-agent";

import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { DevenvHook } from "~/services/devenv-hook";

function fakePi(execution: Partial<ExecResult> | Error) {
	const calls: { command: string; commandArguments: readonly string[]; cwd: string | undefined }[] = [];

	return {
		calls,
		pi: {
			exec: async (command: string, commandArguments: string[], options?: { cwd?: string }) => {
				calls.push({ command, commandArguments, cwd: options?.cwd });

				if (execution instanceof Error)
					throw execution;

				return { stdout: "", stderr: "", code: 0, killed: false, ...execution };
			},
		},
	};
}

describe("DevenvHook.fromPi", () => {
	it.effect("asks devenv in the directory and answers true when it prints the project directory", () =>
		Effect.gen(function* () {
			const { calls, pi } = fakePi({ stdout: "/repo\n" });

			assert.isTrue(yield* DevenvHook.fromPi(pi).activates("/repo/packages"));

			assert.deepStrictEqual(calls, [
				{ command: "devenv", commandArguments: ["hook-should-activate"], cwd: "/repo/packages" },
			]);
		}));

	it.effect("answers false when devenv prints nothing", () =>
		Effect.gen(function* () {
			assert.isFalse(yield* DevenvHook.fromPi(fakePi({ stdout: "\n" }).pi).activates("/tmp"));
		}));

	it.effect("answers false on a nonzero exit, a timeout, or when devenv cannot run", () =>
		Effect.gen(function* () {
			assert.isFalse(yield* DevenvHook.fromPi(fakePi({ stdout: "/repo", code: 1 }).pi).activates("/repo"));
			assert.isFalse(yield* DevenvHook.fromPi(fakePi({ stdout: "/repo", killed: true }).pi).activates("/repo"));
			assert.isFalse(yield* DevenvHook.fromPi(fakePi(new Error("spawn devenv ENOENT")).pi).activates("/repo"));
		}));
});

describe("DevenvHook.never", () => {
	it.effect("answers false", () =>
		Effect.gen(function* () {
			assert.isFalse(yield* DevenvHook.never.activates("/repo"));
		}));
});
