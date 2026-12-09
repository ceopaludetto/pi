import type { AgentState, AgentStatus, Pane, Ports, ProcessInformation, ResumeRecord } from "./types";

import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { AGENT_STATES } from "~/configuration/settings";

const TERMINAL_CREATOR = "com.superlogical.terminal";

const SessionView = Schema.fromJsonString(Schema.Struct({
	windows: Schema.Array(Schema.Struct({
		window_id: Schema.String,
		label: Schema.optional(Schema.String),
		layers: Schema.Array(Schema.Struct({ blocks: Schema.Array(Schema.Struct({ block_id: Schema.String })) })),
	})),
}));

const decodeSessionView = Schema.decodeUnknownResult(SessionView);

const ProgramStatus = Schema.fromJsonString(Schema.Struct({
	records: Schema.Array(Schema.Struct({
		state: Schema.String,
		updated_at: Schema.String,
		kind: Schema.optional(Schema.String),
		app: Schema.optional(Schema.String),
		effective_app: Schema.optional(Schema.String),
		msg: Schema.optional(Schema.String),
	})),
}));

const decodeProgramStatus = Schema.decodeUnknownResult(ProgramStatus);

const ProcessOutput = Schema.fromJsonString(Schema.Struct({
	last_exit: Schema.NullOr(Schema.Struct({ exit_code: Schema.Number, error: Schema.optional(Schema.String) })),
	foreground: Schema.optional(Schema.NullOr(Schema.Struct({
		name: Schema.String,
		argv0: Schema.optional(Schema.String),
	}))),
}));

const decodeProcess = Schema.decodeUnknownResult(ProcessOutput);

const ResumeRecords = Schema.fromJsonString(Schema.Struct({
	records: Schema.Array(Schema.Struct({
		program: Schema.String,
		cwd: Schema.optional(Schema.String),
		chosen: Schema.optional(Schema.Boolean),
		command: Schema.Array(Schema.String),
		reported_command: Schema.optional(Schema.Array(Schema.String)),
	})),
}));

const decodeResumeRecords = Schema.decodeUnknownResult(ResumeRecords);

const PortsOutput = Schema.fromJsonString(Schema.Struct({
	status: Schema.String,
	ports: Schema.NullOr(Schema.Array(Schema.Struct({
		port: Schema.Number,
		address: Schema.String,
		pid: Schema.Number,
	}))),
}));

const decodePorts = Schema.decodeUnknownResult(PortsOutput);

const BlockList = Schema.fromJsonString(Schema.Struct({
	blocks: Schema.Array(Schema.Struct({
		block_id: Schema.String,
		label: Schema.optional(Schema.String),
		creator_name: Schema.optional(Schema.String),
		window_id: Schema.optional(Schema.String),
	})),
}));

const decodeBlockList = Schema.decodeUnknownResult(BlockList);

const RunOutput = Schema.fromJsonString(Schema.Struct({
	block_ids: Schema.NonEmptyArray(Schema.String),
}));

const decodeRunOutput = Schema.decodeUnknownResult(RunOutput);

const RunWindow = Schema.fromJsonString(Schema.Struct({ window_id: Schema.String }));
const decodeRunWindow = Schema.decodeUnknownResult(RunWindow);

function isAgentState(state: string): state is AgentState {
	return (AGENT_STATES as readonly string[]).includes(state);
}

/** A tab and every block in its layers, floating ones included. */
export type WindowBlocks = {
	readonly window: string;
	readonly blocks: readonly string[];
};

/** The window holding `block` in a `session.view` result, with all its blocks; undefined when none holds it. */
export function windowBlocksOf(standardOutput: string, block: string): WindowBlocks | undefined {
	return Result.match(decodeSessionView(standardOutput), {
		onFailure: () => undefined,
		onSuccess: (view) => {
			const blocksOf = (window: (typeof view.windows)[number]) =>
				window.layers.flatMap((layer) => layer.blocks.map((candidate) => candidate.block_id));

			const holding = view.windows.find((window) => blocksOf(window).includes(block));

			return holding === undefined ? undefined : { window: holding.window_id, blocks: blocksOf(holding) };
		},
	});
}

/** The window holding `block` in a `session.view` result, or undefined when none does or it does not decode. */
export function windowOf(standardOutput: string, block: string): string | undefined {
	return windowBlocksOf(standardOutput, block)?.window;
}

/** The name of each window (tab) in a `session.view` result, by window id; empty when the output does not decode. */
export function tabsOf(standardOutput: string): ReadonlyMap<string, string> {
	return Result.match(decodeSessionView(standardOutput), {
		onFailure: () => new Map<string, string>(),
		onSuccess: (view) =>
			new Map(view.windows.flatMap((window) => window.label === undefined ? [] : [[window.window_id, window.label]])),
	});
}

/**
 * The records of a `program_resume_records` result. A record's command is the one the program reported, which is
 * the one Rex rebuilt from it when it differs.
 */
export function resumeRecordsOf(standardOutput: string): Result.Result<readonly ResumeRecord[], string> {
	return Result.match(decodeResumeRecords(standardOutput), {
		onFailure: (error) => Result.fail(String(error)),
		onSuccess: ({ records }) =>
			Result.succeed(records.map((record) => ({
				program: record.program,
				command: record.reported_command ?? record.command,
				chosen: record.chosen === true,
				workingDirectory: record.cwd,
			}))),
	});
}

/**
 * The newest record in a `program_status` result: Ok(undefined) when no program reported, Err when the output does
 * not decode. Rex says to read an unknown state as idle.
 */
export function statusOf(standardOutput: string): Result.Result<AgentStatus | undefined, string> {
	return Result.match(decodeProgramStatus(standardOutput), {
		onFailure: (error) => Result.fail(String(error)),
		onSuccess: ({ records }) => {
			const newest = records
				.map((record) => ({ record, updatedAt: Date.parse(record.updated_at) }))
				.reduce<{ record: (typeof records)[number]; updatedAt: number } | undefined>(
					(best, candidate) => best === undefined || candidate.updatedAt > best.updatedAt ? candidate : best,
					undefined,
				);

			if (newest === undefined)
				return Result.succeed(undefined);

			const { record, updatedAt } = newest;

			return Result.succeed({
				state: isAgentState(record.state) ? record.state : "idle",
				updatedAt,
				app: record.app ?? record.effective_app,
				message: record.msg,
				waitingFor: record.kind,
			});
		},
	});
}

export function processOf(standardOutput: string): Result.Result<ProcessInformation, string> {
	return Result.match(decodeProcess(standardOutput), {
		onFailure: (error) => Result.fail(String(error)),
		onSuccess: (information) =>
			Result.succeed({
				foreground: information.foreground == null
					? undefined
					: information.foreground.argv0 ?? information.foreground.name,
				exit: information.last_exit === null
					? undefined
					: { code: information.last_exit.exit_code, error: information.last_exit.error },
			}),
	});
}

export function portsOf(standardOutput: string): Result.Result<Ports, string> {
	return Result.match(decodePorts(standardOutput), {
		onFailure: (error) => Result.fail(String(error)),
		onSuccess: (output) =>
			Result.succeed({
				listeners: (output.ports ?? []).map((entry) => ({
					port: entry.port,
					address: entry.address,
					processIdentifier: entry.pid,
				})),
				isPartial: output.status === "partial",
			}),
	});
}

export function panesOf(standardOutput: string): Result.Result<readonly Pane[], string> {
	return Result.match(decodeBlockList(standardOutput), {
		onFailure: (error) => Result.fail(String(error)),
		onSuccess: ({ blocks }) =>
			Result.succeed(blocks.map((block) => ({
				block: block.block_id,
				label: block.label ?? "",
				window: block.window_id,
				isTerminal: block.creator_name === TERMINAL_CREATOR,
			}))),
	});
}

/** The window (the tab) `rex run --json` printed for a new tab, or undefined when its output has none. */
export function openedWindow(standardOutput: string): string | undefined {
	return Result.match(decodeRunWindow(standardOutput), {
		onFailure: () => undefined,
		onSuccess: (output) => output.window_id,
	});
}

/** The block id `rex run --json` or `session.new_layer` printed, or undefined when its output has none. */
export function openedBlock(standardOutput: string): string | undefined {
	return Result.match(decodeRunOutput(standardOutput), {
		onFailure: () => undefined,
		onSuccess: (output) => output.block_ids[0],
	});
}
