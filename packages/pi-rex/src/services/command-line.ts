import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { RexFailed } from "~/configuration/errors";
import { COMMAND_TIMEOUT_MILLISECONDS } from "~/configuration/settings";
import { PiApi } from "~/utilities/define-program";
import { rexBinaryFrom } from "~/utilities/environment";

/** The rex CLI. The seam tests replace. */
export class RexCommandLine extends Context.Service<RexCommandLine, {
	/** Standard output of `rex <commandArguments>`; fails on a nonzero exit, a timeout, or an abort. */
	readonly run: (commandArguments: readonly string[]) => Effect.Effect<string, RexFailed>;
}>()("rex/RexCommandLine") {
	/** Runs `binary` through `pi.exec`. */
	public static readonly fromPi = (pi: Pick<ExtensionAPI, "exec">, binary: string) =>
		RexCommandLine.of({
			run: Effect.fn("rex.command-line")(function* (commandArguments) {
				yield* Effect.annotateCurrentSpan({ "rex.arguments": commandArguments.join(" ") });

				const result = yield* Effect.tryPromise({
					try: (signal) => pi.exec(binary, [...commandArguments], { signal, timeout: COMMAND_TIMEOUT_MILLISECONDS }),
					catch: (cause) =>
						new RexFailed({ commandArguments, code: -1, standardError: String(cause), killed: false }),
				});

				if (result.code !== 0 || result.killed) {
					return yield* new RexFailed({
						commandArguments,
						code: result.code,
						standardError: result.stderr,
						killed: result.killed,
					});
				}

				return result.stdout;
			}),
		});

	/** Runs `$REX_BIN_DIR/rex` when set (Rex terminals set it; PATH may lack rex), else `rex` on PATH. */
	public static readonly layer = Layer.effect(
		RexCommandLine,
		Effect.map(PiApi, (pi) => RexCommandLine.fromPi(pi, rexBinaryFrom(process.env))),
	);
}
