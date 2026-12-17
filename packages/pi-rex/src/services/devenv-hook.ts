import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { COMMAND_TIMEOUT_MILLISECONDS } from "~/configuration/settings";
import { PiApi } from "~/utilities/define-program";

/** Whether devenv's shell hook would start `devenv shell` in a directory. The seam tests replace. */
export class DevenvHook extends Context.Service<DevenvHook, {
	/** Never fails: a missing `devenv`, a failure or a timeout all answer `false`. */
	readonly activates: (directory: string) => Effect.Effect<boolean>;
}>()("rex/DevenvHook") {
	/** Answers `false` everywhere. */
	public static readonly never = DevenvHook.of({ activates: () => Effect.succeed(false) });

	/**
	 * Runs `devenv hook-should-activate` in the directory through `pi.exec`.
	 * It prints the project directory and exits 0 when the hook would activate.
	 */
	public static readonly fromPi = (pi: Pick<ExtensionAPI, "exec">) =>
		DevenvHook.of({
			activates: Effect.fn("rex.devenv-hook")(function* (directory) {
				const result = yield* Effect.tryPromise({
					try: (signal) =>
						pi.exec("devenv", ["hook-should-activate"], {
							signal,
							cwd: directory,
							timeout: COMMAND_TIMEOUT_MILLISECONDS,
						}),
					catch: () => "failed",
				}).pipe(Effect.orElseSucceed(() => undefined));

				return result !== undefined && result.code === 0 && !result.killed && result.stdout.trim() !== "";
			}),
		});

	public static readonly layer = Layer.effect(DevenvHook, Effect.map(PiApi, DevenvHook.fromPi));
}
