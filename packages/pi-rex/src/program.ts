import type { Watch } from "~/services/watcher";
import type { PiApi } from "~/utilities/define-program";

import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { specification } from "~/configuration/specification";
import { Terminals } from "~/services/terminals";
import { Watcher } from "~/services/watcher";
import { joinTextContent } from "~/utilities/content";
import { defineProgram, PiCommandContext, PiToolContext } from "~/utilities/define-program";
import { describeBackground, describeBackgroundEntry } from "~/utilities/descriptions";
import { parseRequest } from "~/utilities/request";

const NO_WATCHES = "No background watches";

const STOP_ALL = "Stop all";

const STOP = "Stop";

const FOCUS = "Focus the pane";

/** The services of the extension: `Watcher` runs its watches on `Terminals`, which the `rex` tool also uses. */
const layer: Layer.Layer<Terminals | Watcher, never, PiApi> = Layer.provideMerge(Watcher.layer, Terminals.layer);

/** `/background` with a UI: pick a watch or a sleep from a list, then stop it or focus its pane. */
const chooseBackground = Effect.fnUntraced(function* (watches: readonly Watch[], now: number) {
	const context = yield* PiCommandContext;
	const watcher = yield* Watcher;
	const labels = watches.map((watch) => describeBackgroundEntry(watch, now));
	const choice = yield* Effect.promise(() =>
		context.ui.select("Background", watches.length > 1 ? [...labels, STOP_ALL] : labels));

	if (choice === STOP_ALL)
		return yield* watcher.cancel("all");

	const watch = watches[labels.indexOf(choice ?? "")];

	if (watch === undefined)
		return;

	const actions = watch.kind === "Pane" ? [STOP, FOCUS] : [STOP];
	const action = yield* Effect.promise(() => context.ui.select(describeBackgroundEntry(watch, now), actions));

	if (action === STOP)
		yield* watcher.cancel(watch.name, watch.kind);

	if (action === FOCUS)
		yield* Terminals.use((terminals) => terminals.run({ kind: "Focus", target: watch.name }));
});

// The manifest loads the program through its default export.
// ast-grep-ignore: no-default-exports-typescript
export default defineProgram<typeof specification, Terminals | Watcher, never>(specification, layer, {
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

				if (watches.length > 0 && context.hasUI)
					return yield* chooseBackground(watches, now);

				context.ui.notify(watches.length > 0 ? describeBackground(watches, now) : NO_WATCHES, "info");
			}),
	},
	tools: {
		rex: (parameters) =>
			Effect.gen(function* () {
				const context = yield* PiToolContext;
				const request = yield* Effect.fromResult(parseRequest(parameters, context.cwd));

				if (request.kind === "Watch")
					return yield* Effect.flatMap(Watcher, (watcher) => watcher.start(request, context));

				if (request.kind === "Sleep")
					return yield* Effect.flatMap(Watcher, (watcher) => watcher.sleep(request, context));

				const reply = yield* Terminals.use((terminals) => terminals.run(request));
				const watch = request.kind === "Open" ? request.watch : undefined;

				if (request.kind !== "Open" || watch === undefined)
					return reply;

				// The terminal is open and its agent has the prompt: watch it as the watch action does.
				const watching = yield* Effect.flatMap(Watcher, (watcher) =>
					watcher.start({ kind: "Watch", targets: [request.label], ...watch }, context));

				return {
					content: [
						{ type: "text" as const, text: `${joinTextContent(reply.content)} ${joinTextContent(watching.content)}` },
					],
					details: { ...reply.details, watching: true },
				};
			}),
	},
});
