import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import * as Console from "effect/Console";
import * as Effect from "effect/Effect";

import { synchronize } from "./synchronize.ts";

const { values } = parseArgs({
	options: {
		repository: { type: "string" },
		ref: { type: "string" },
		check: { type: "boolean", default: false },
	},
});

const program = synchronize({
	packageDirectory: fileURLToPath(new URL("..", import.meta.url)),
	repository: values.repository,
	ref: values.ref,
	check: values.check,
}).pipe(
	Effect.catch((error) => Console.error(error.message).pipe(Effect.andThen(Effect.sync(() => {
		process.exitCode = 1;
	})))),
);

Effect.runFork(program);
