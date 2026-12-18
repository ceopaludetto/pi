/**
 * The startup half of an extension: what it registers, with no Effect import. Pi loads every extension entry before
 * its first paint, and a static `effect` import there costs ~110 ms of startup; this module keeps it at ~0. The Effect
 * program (./define-program.ts) is loaded with `import()` on its first callback, never before.
 *
 * `test/utilities/manifest.test.ts` fails if an extension entry imports anything heavy.
 */
import type {
	AgentToolResult,
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionToolContext,
} from "@earendil-works/pi-coding-agent";
import type { Static, TSchema } from "typebox";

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
	readonly commands: Readonly<Record<string, CommandSpecification>>;
	readonly tools: Readonly<Record<string, ToolSpecification>>;
};

export function defineSpecification<const Spec extends Specification>(specification: Spec): Spec {
	return specification;
}

/**
 * A started program: one dispatcher per callback kind over one Effect runtime.
 * Each takes the name it was registered under; the program owns the typed handlers.
 * Tool parameters arrive undecoded: the program checks them against the tool's schema.
 */
export type Started<Spec extends Specification> = {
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

/** What registration needs from Pi; tests pass a fake. */
export type Host = {
	readonly on: (name: "session_shutdown", handler: () => Promise<void>) => void;
	readonly registerCommand: ExtensionAPI["registerCommand"];
	readonly registerTool: ExtensionAPI["registerTool"];
};

/**
 * Registers `specification` on `host`. `start` runs once, on the first callback, and the program it returns is
 * disposed on `session_shutdown`.
 */
export function register<Spec extends Specification>(
	specification: Spec,
	host: Host,
	start: () => Promise<Started<Spec>>,
): void {
	let started: Promise<Started<Spec>> | undefined;

	const program = (): Promise<Started<Spec>> => (started ??= start());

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
				on: (name, handler) => pi.on(name, handler),
				registerCommand: pi.registerCommand.bind(pi),
				registerTool: pi.registerTool.bind(pi),
			},
			() => load().then((module) => module.default.start(pi)),
		);
}
