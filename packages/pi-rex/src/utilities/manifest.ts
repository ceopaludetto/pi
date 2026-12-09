/**
 * The startup half of an extension: what it subscribes to and registers, with
 * no Effect import. Pi loads every extension entry before its first paint, and
 * a static `effect` import there costs ~110 ms of startup; this module keeps it
 * at ~0. The Effect program (./define-program.ts) is loaded with `import()` on its
 * first callback, never before.
 *
 * Pi awaits each event handler in turn, `session_start` included, before it
 * finishes starting. An event dispatched `"detached"` resolves at once and runs
 * on a later macrotask, so loading its program never holds Pi's startup chain.
 *
 * `test/utilities/manifest.test.ts` fails if an extension entry imports anything heavy.
 */
import type {
	AfterProviderResponseEvent,
	AgentEndEvent,
	AgentSettledEvent,
	AgentStartEvent,
	AgentToolResult,
	BeforeAgentStartEvent,
	BeforeAgentStartEventResult,
	ContextEvent,
	ContextEventResult,
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
	ExtensionToolContext,
	InputEvent,
	InputEventResult,
	MessageEndEvent,
	MessageEndEventResult,
	ModelSelectEvent,
	SessionCompactEvent,
	SessionShutdownEvent,
	SessionStartEvent,
	SessionTreeEvent,
	ToolCallEvent,
	ToolCallEventResult,
	ToolResultEvent,
	ToolResultEventResult,
	TurnEndEvent,
	TurnEndEventResult,
	TurnStartEvent,
} from "@earendil-works/pi-coding-agent";
import type { Static, TSchema } from "typebox";

/** Pi events an extension can subscribe to: the event payload and what a handler may return. */
export type EventMap = {
	readonly session_start: { readonly event: SessionStartEvent; readonly result: undefined };
	readonly session_shutdown: { readonly event: SessionShutdownEvent; readonly result: undefined };
	readonly session_tree: { readonly event: SessionTreeEvent; readonly result: undefined };
	readonly session_compact: { readonly event: SessionCompactEvent; readonly result: undefined };
	readonly context: { readonly event: ContextEvent; readonly result: ContextEventResult };
	readonly before_agent_start: {
		readonly event: BeforeAgentStartEvent;
		readonly result: BeforeAgentStartEventResult;
	};
	readonly agent_start: { readonly event: AgentStartEvent; readonly result: undefined };
	readonly agent_end: { readonly event: AgentEndEvent; readonly result: undefined };
	readonly agent_settled: { readonly event: AgentSettledEvent; readonly result: undefined };
	readonly after_provider_response: { readonly event: AfterProviderResponseEvent; readonly result: undefined };
	readonly turn_start: { readonly event: TurnStartEvent; readonly result: undefined };
	readonly turn_end: { readonly event: TurnEndEvent; readonly result: TurnEndEventResult };
	readonly message_end: { readonly event: MessageEndEvent; readonly result: MessageEndEventResult };
	readonly model_select: { readonly event: ModelSelectEvent; readonly result: undefined };
	readonly tool_call: { readonly event: ToolCallEvent; readonly result: ToolCallEventResult };
	readonly tool_result: { readonly event: ToolResultEvent; readonly result: ToolResultEventResult };
	readonly input: { readonly event: InputEvent; readonly result: InputEventResult };
};

export type EventName = keyof EventMap;

/**
 * How Pi waits on a handler. `"awaited"`: Pi waits for it and uses its result.
 * `"detached"`: Pi gets `undefined` at once; the handler runs after Pi's emit chain
 * returns. Only events whose result is `undefined` may be detached.
 */
export type Dispatch = "awaited" | "detached";

export type DispatchOf<Name extends EventName> = undefined extends EventMap[Name]["result"]
	? [EventMap[Name]["result"]] extends [undefined] ? Dispatch : "awaited"
	: "awaited";

export type EventsSpecification = { readonly [Name in EventName]?: DispatchOf<Name> };

export type CommandSpecification = {
	readonly description: string;
	/** Fixed argument values offered by tab completion. */
	readonly completions: readonly string[];
};

export type ToolSpecification<Parameters extends TSchema = TSchema> = {
	readonly label: string;
	readonly description: string;
	readonly promptSnippet: string;
	/** Rules Pi adds to the system prompt while the tool is active; each names the tool, since Pi lists them flat. */
	readonly promptGuidelines?: readonly string[];
	/** "sequential" keeps a call from running beside the other calls of the same message. */
	readonly executionMode?: "sequential" | "parallel";
	readonly parameters: Parameters;
};

/** Everything Pi must know at load time. Handlers live in the program, keyed by these names. */
export type Specification = {
	readonly name: string;
	readonly events: EventsSpecification;
	readonly commands: Readonly<Record<string, CommandSpecification>>;
	readonly tools: Readonly<Record<string, ToolSpecification>>;
};

export function defineSpecification<const Spec extends Specification>(specification: Spec): Spec {
	return specification;
}

/** The event names `Spec` subscribes to. */
export type SpecificationEvent<Spec extends Specification> = keyof Spec["events"] & EventName;

/** A handler for event `Name` as Pi calls it, given context `Context`. */
export type EventHandler<Name extends EventName, Context = ExtensionContext> = (
	event: EventMap[Name]["event"],
	context: Context,
) => Promise<EventMap[Name]["result"] | void>;

/**
 * A started program: one dispatcher per callback kind over one Effect runtime.
 * Each takes the name it was registered under; the program owns the typed handlers.
 * Tool parameters arrive undecoded: the program checks them against the tool's schema.
 */
export type Started<Spec extends Specification, Context = ExtensionContext> = {
	readonly event: <Name extends SpecificationEvent<Spec>>(
		name: Name,
		payload: EventMap[Name]["event"],
		context: Context,
	) => Promise<EventMap[Name]["result"] | void>;
	readonly command: (
		name: keyof Spec["commands"] & string,
		argumentsText: string,
		context: ExtensionCommandContext,
	) => Promise<void>;
	readonly tool: (
		name: keyof Spec["tools"] & string,
		parameters: Static<TSchema>,
		signal: AbortSignal | undefined,
		context: ExtensionToolContext,
	) => Promise<AgentToolResult<unknown>>;
	readonly dispose: () => Promise<void>;
};

export type Program<Spec extends Specification> = {
	readonly start: (pi: ExtensionAPI) => Started<Spec>;
};

export type LoadProgram<Spec extends Specification> = () => Promise<{ readonly default: Program<Spec> }>;

/**
 * What registration needs from Pi; tests pass a fake. `Context` is the context
 * events carry: Pi's `ExtensionContext`, or a test's small stand-in.
 */
export type Host<Context> = {
	readonly on: <Name extends EventName>(name: Name, handler: EventHandler<Name, Context>) => void;
	readonly registerCommand: ExtensionAPI["registerCommand"];
	readonly registerTool: ExtensionAPI["registerTool"];
};

/** The part of an event context a failed program load is reported through. */
export type Notifies = {
	readonly ui: { readonly notify: (message: string, type: "error") => void };
};

/**
 * One `pi.on` per event, each checked against Pi's overload for that name, so
 * a handler's payload and result types are Pi's own. A key added to EventMap
 * is a compile error here until it has its line.
 */
const ON: { readonly [Name in EventName]: (pi: ExtensionAPI, handler: EventHandler<Name>) => void } = {
	session_start: (pi, handler) => {
		pi.on("session_start", handler);
	},
	session_shutdown: (pi, handler) => {
		pi.on("session_shutdown", handler);
	},
	session_tree: (pi, handler) => {
		pi.on("session_tree", handler);
	},
	session_compact: (pi, handler) => {
		pi.on("session_compact", handler);
	},
	context: (pi, handler) => {
		pi.on("context", handler);
	},
	before_agent_start: (pi, handler) => {
		pi.on("before_agent_start", handler);
	},
	agent_start: (pi, handler) => {
		pi.on("agent_start", handler);
	},
	agent_end: (pi, handler) => {
		pi.on("agent_end", handler);
	},
	agent_settled: (pi, handler) => {
		pi.on("agent_settled", handler);
	},
	after_provider_response: (pi, handler) => {
		pi.on("after_provider_response", handler);
	},
	turn_start: (pi, handler) => {
		pi.on("turn_start", handler);
	},
	turn_end: (pi, handler) => {
		pi.on("turn_end", handler);
	},
	message_end: (pi, handler) => {
		pi.on("message_end", handler);
	},
	model_select: (pi, handler) => {
		pi.on("model_select", handler);
	},
	tool_call: (pi, handler) => {
		pi.on("tool_call", handler);
	},
	tool_result: (pi, handler) => {
		pi.on("tool_result", handler);
	},
	input: (pi, handler) => {
		pi.on("input", handler);
	},
};

/** A value of type `never`: a `switch` reached its `default` with every case handled. */
function absurd(value: never): never {
	throw new Error(`unreachable: ${String(value)}`);
}

/**
 * Registers `specification` on `host`. `start` runs once, on the first callback, and
 * the program it returns is disposed on `session_shutdown`. Detached handlers
 * queued before shutdown are dropped.
 */
export function register<Spec extends Specification, Context extends Notifies>(
	specification: Spec,
	host: Host<Context>,
	start: () => Promise<Started<Spec, Context>>,
): void {
	let started: Promise<Started<Spec, Context>> | undefined;
	let shutDown = false;

	const program = (): Promise<Started<Spec, Context>> => (started ??= start());

	const detach = <Name extends SpecificationEvent<Spec>>(
		name: Name,
		event: EventMap[Name]["event"],
		context: Context,
	): void => {
		setTimeout(() => {
			if (shutDown)
				return;

			program().then(
				(running) => running.event(name, event, context),
				(error) => context.ui.notify(`${specification.name}: loading failed:\n${String(error)}`, "error"),
			);
		}, 0);
	};

	const subscribe = (name: SpecificationEvent<Spec>, dispatch: Dispatch): void => {
		switch (dispatch) {
			case "awaited":
				host.on(name, async (event, context) => (await program()).event(name, event, context));
				break;

			case "detached":
				host.on(name, async (event, context) => detach(name, event, context));
				break;

			default:
				absurd(dispatch);
		}
	};

	/** Object.keys widens to string; this checks a key really is one of the specification's events. */
	const isSpecificationEvent = (name: string): name is SpecificationEvent<Spec> =>
		Object.hasOwn(ON, name) && Object.hasOwn(specification.events, name);

	for (const name of Object.keys(specification.events)) {
		if (!isSpecificationEvent(name))
			continue;

		const dispatch = specification.events[name];

		if (dispatch !== undefined)
			subscribe(name, dispatch);
	}

	for (const [name, command] of Object.entries(specification.commands)) {
		host.registerCommand(name, {
			description: command.description,
			getArgumentCompletions: (prefix) =>
				command.completions.flatMap((value) => value.startsWith(prefix) ? [{ value, label: value }] : []),
			handler: async (argumentsText, context) => (await program()).command(name, argumentsText, context),
		});
	}

	for (const [name, tool] of Object.entries(specification.tools)) {
		host.registerTool({
			name,
			label: tool.label,
			description: tool.description,
			promptSnippet: tool.promptSnippet,
			promptGuidelines: tool.promptGuidelines === undefined ? undefined : [...tool.promptGuidelines],
			executionMode: tool.executionMode,
			parameters: tool.parameters,
			execute: async (_toolCallIdentifier, parameters, signal, _onUpdate, context) =>
				(await program()).tool(name, parameters, signal, context),
		});
	}

	host.on("session_shutdown", async () => {
		shutDown = true;

		if (started !== undefined)
			await (await started).dispose();
	});
}

/**
 * The Pi extension factory: registers `specification` on Pi and loads the program with `import()` on its first
 * callback.
 */
export function defineExtension<Spec extends Specification>(specification: Spec, load: LoadProgram<Spec>) {
	return (pi: ExtensionAPI): void =>
		register(
			specification,
			{
				on: (name, handler) => ON[name](pi, handler),
				registerCommand: pi.registerCommand.bind(pi),
				registerTool: pi.registerTool.bind(pi),
			},
			() => load().then((module) => module.default.start(pi)),
		);
}
