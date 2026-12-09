import type { Reply } from "~/services/terminals";
import type { PiApi } from "~/utilities/define-program";

import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { specification } from "~/configuration/specification";
import { Terminals } from "~/services/terminals";
import { Watcher } from "~/services/watcher";
import { defineProgram, PiCommandContext, PiToolContext } from "~/utilities/define-program";
import { describeWatches } from "~/utilities/descriptions";
import { parseRequest } from "~/utilities/request";

function textOf(reply: Reply): string {
	return reply.content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
}

const NO_WATCHES = "No background watches";

/** The services of the extension: `Watcher` runs its watches on `Terminals`, which the `rex` tool also uses. */
const layer: Layer.Layer<Terminals | Watcher, never, PiApi> = Layer.provideMerge(Watcher.layer, Terminals.layer);

// The manifest loads the program through its default export.
// ast-grep-ignore: no-default-exports-typescript
export default defineProgram<typeof specification, Terminals | Watcher, never>(specification, layer, {
	events: {},
	commands: {
		background: (argumentsText) =>
			Effect.gen(function* () {
				const context = yield* PiCommandContext;
				const watcher = yield* Watcher;
				const [action, ...rest] = argumentsText.trim().split(/\s+/);

				if (action === "cancel") {
					yield* watcher.cancel(rest.join(" "));

					return;
				}

				const watches = yield* watcher.list;
				const now = yield* Clock.currentTimeMillis;

				context.ui.notify(watches.length > 0 ? describeWatches(watches, now) : NO_WATCHES, "info");
			}),
	},
	tools: {
		rex: (parameters) =>
			Effect.gen(function* () {
				const context = yield* PiToolContext;
				const request = yield* Effect.fromResult(parseRequest(parameters, context.cwd));

				if (request.kind === "Watch")
					return yield* Effect.flatMap(Watcher, (watcher) => watcher.start(request, context));

				const reply = yield* Terminals.use((terminals) => terminals.run(request));
				const watch = request.kind === "Open" ? request.watch : undefined;

				if (request.kind !== "Open" || watch === undefined)
					return reply;

				// The terminal is open and its agent has the prompt: watch it as the watch action does.
				const watching = yield* Effect.flatMap(Watcher, (watcher) =>
					watcher.start({ kind: "Watch", targets: [request.label], ...watch }, context));

				return {
					content: [{ type: "text" as const, text: `${textOf(reply)} ${textOf(watching)}` }],
					details: { ...reply.details, watching: true },
				};
			}),
	},
});
