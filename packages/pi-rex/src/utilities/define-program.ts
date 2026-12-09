import type { EventMap, Program, Specification, SpecificationEvent, Started } from "./manifest";
/**
 * The Effect half of an extension, loaded with `import()` by ./manifest.ts.
 * One `ManagedRuntime` per extension holds its layer; every Pi callback runs
 * as an Effect with the call's context provided as a service.
 *
 * Failure policy, per callback kind:
 * - events fail open: the cause is shown with `ui.notify` and the handler
 *   returns nothing, so a broken extension never blocks a tool call or a turn.
 * - commands report the same way; there is no caller to return to.
 * - tools reject with the pretty cause, which Pi turns into an error result,
 *   and on parameters their schema rejects (Pi checks them first, so this is a defect).
 * Interruption (Pi's abort signal, or shutdown) is silent.
 */
import type {
	AgentToolResult,
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
	ExtensionToolContext,
} from "@earendil-works/pi-coding-agent";
import type { Static } from "typebox";

import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Option from "effect/Option";
import { Value } from "typebox/value";

/** The extension's handle on Pi: register entries, send messages, read session state. */
export class PiApi extends Context.Service<PiApi, ExtensionAPI>()("pi-effect/PiApi") {}

/** The context of the event being handled. */
export class PiContext extends Context.Service<PiContext, ExtensionContext>()("pi-effect/PiContext") {}

/** The context of the command being run. */
export class PiCommandContext
	extends Context.Service<PiCommandContext, ExtensionCommandContext>()("pi-effect/PiCommandContext") {}

/** The context of the tool call being executed. */
export class PiToolContext extends Context.Service<PiToolContext, ExtensionToolContext>()("pi-effect/PiToolContext") {}

/**
 * Handlers for every name in the specification; a missing or extra key is a type error.
 * `Requirements` is what the extension's layer provides. Errors are `unknown` because this
 * is the boundary where every failure is reported (see the module comment).
 */
export type Handlers<Spec extends Specification, Requirements> = {
	readonly events: {
		readonly [Name in SpecificationEvent<Spec>]: (
			event: EventMap[Name]["event"],
		) => Effect.Effect<EventMap[Name]["result"] | void, unknown, Requirements | PiApi | PiContext>
	};
	readonly commands: {
		readonly [Name in keyof Spec["commands"]]: (
			argumentsText: string,
		) => Effect.Effect<void, unknown, Requirements | PiApi | PiCommandContext>
	};
	readonly tools: {
		readonly [Name in keyof Spec["tools"]]: (
			parameters: Static<Spec["tools"][Name]["parameters"]>,
		) => Effect.Effect<AgentToolResult<unknown>, unknown, Requirements | PiApi | PiToolContext>
	};
};

function report(context: ExtensionContext, where: string, cause: Cause.Cause<unknown>): void {
	if (Cause.hasInterruptsOnly(cause))
		return;

	context.ui.notify(`${where} failed:\n${Cause.pretty(cause)}`, "error");
}

/**
 * The program for `specification`. `layer` builds the extension's services once, on the
 * first callback, and is released on `session_shutdown`.
 */
export function defineProgram<Spec extends Specification, Requirements, LayerError>(
	specification: Spec,
	layer: Layer.Layer<Requirements, LayerError, PiApi>,
	handlers: Handlers<Spec, Requirements>,
): Program<Spec> {
	return {
		start: (pi): Started<Spec> => {
			const runtime = ManagedRuntime.make(Layer.provideMerge(layer, Layer.succeed(PiApi, pi)));

			return {
				event: async (name, payload, context) => {
					const exit = await runtime.runPromiseExit(
						Effect.provideService(handlers.events[name](payload), PiContext, context),
						{ signal: context.signal },
					);

					if (Exit.isSuccess(exit))
						return exit.value;

					report(context, `${specification.name}: ${name}`, exit.cause);

					return undefined;
				},
				command: async (name, argumentsText, context) => {
					const exit = await runtime.runPromiseExit(
						Effect.provideService(handlers.commands[name](argumentsText), PiCommandContext, context),
						{ signal: context.signal },
					);

					if (Exit.isFailure(exit))
						report(context, `${specification.name}: /${name}`, exit.cause);
				},
				tool: async (name, parameters, signal, context) => {
					const tool = specification.tools[name];

					if (tool === undefined)
						throw new Error(`${specification.name}: no tool ${name} in the specification`);

					// Pi validated `parameters` against this schema already; checking again gives the handler a typed value.
					if (!Value.Check(tool.parameters, parameters)) {
						const reasons = [...Value.Errors(tool.parameters, parameters)].map((error) => error.message);

						throw new Error(
							`${specification.name}: ${name} got parameters its schema rejects: ${JSON.stringify(reasons)}`,
						);
					}

					const exit = await runtime.runPromiseExit(
						Effect.provideService(
							handlers.tools[name](parameters as Static<Spec["tools"][typeof name]["parameters"]>),
							PiToolContext,
							context,
						),
						{ signal },
					);

					if (Exit.isSuccess(exit))
						return exit.value;

					// Pi's abort: a plain result, since Pi already shows the turn as aborted.
					if (Cause.hasInterruptsOnly(exit.cause))
						return { content: [{ type: "text", text: "Aborted." }], details: undefined };

					// An expected failure is a typed value whose message is written for the model: no stack.
					const expected = Option.getOrUndefined(Cause.findErrorOption(exit.cause));

					if (expected instanceof Error)
						throw new Error(expected.message);

					throw new Error(`${specification.name}: ${name} failed:\n${Cause.pretty(exit.cause)}`);
				},
				dispose: () => runtime.dispose(),
			};
		},
	};
}
