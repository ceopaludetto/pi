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

const ProcessOutput = Schema.fromJsonString(Schema.Struct({
	last_exit: Schema.NullOr(Schema.Struct({ exit_code: Schema.Number, error: Schema.optional(Schema.String) })),
	foreground: Schema.optional(Schema.NullOr(Schema.Struct({
		name: Schema.String,
		argv0: Schema.optional(Schema.String),
	}))),
}));

const ResumeRecords = Schema.fromJsonString(Schema.Struct({
	records: Schema.Array(Schema.Struct({
		program: Schema.String,
		cwd: Schema.optional(Schema.String),
		chosen: Schema.optional(Schema.Boolean),
		command: Schema.Array(Schema.String),
		reported_command: Schema.optional(Schema.Array(Schema.String)),
	})),
}));

const PortsOutput = Schema.fromJsonString(Schema.Struct({
	status: Schema.String,
	ports: Schema.NullOr(Schema.Array(Schema.Struct({
		port: Schema.Number,
		address: Schema.String,
		pid: Schema.Number,
	}))),
}));

const BlockList = Schema.fromJsonString(Schema.Struct({
	blocks: Schema.Array(Schema.Struct({
		block_id: Schema.String,
		label: Schema.optional(Schema.String),
		creator_name: Schema.optional(Schema.String),
		window_id: Schema.optional(Schema.String),
	})),
}));

const RunOutput = Schema.fromJsonString(Schema.Struct({
	block_ids: Schema.NonEmptyArray(Schema.String),
}));

const RunWindow = Schema.fromJsonString(Schema.Struct({ window_id: Schema.String }));

const decodeSessionView = Schema.decodeUnknownResult(SessionView);
const decodeRunOutput = Schema.decodeUnknownResult(RunOutput);
const decodeRunWindow = Schema.decodeUnknownResult(RunWindow);

/** A decoder of rex's output into `Decoded`, whose failure is the schema error as text. */
function decoder<Output, Failure, Decoded>(
	decode: (standardOutput: string) => Result.Result<Output, Failure>,
	transform: (output: Output) => Decoded,
): (standardOutput: string) => Result.Result<Decoded, string> {
	return (standardOutput) => Result.mapBoth(decode(standardOutput), { onFailure: String, onSuccess: transform });
}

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
	const view = Result.getOrUndefined(decodeSessionView(standardOutput));

	const blocksOf = (window: NonNullable<typeof view>["windows"][number]) =>
		window.layers.flatMap((layer) => layer.blocks.map((candidate) => candidate.block_id));

	const holding = view?.windows.find((window) => blocksOf(window).includes(block));

	return holding === undefined ? undefined : { window: holding.window_id, blocks: blocksOf(holding) };
}

/** The window holding `block` in a `session.view` result, or undefined when none does or it does not decode. */
export function windowOf(standardOutput: string, block: string): string | undefined {
	return windowBlocksOf(standardOutput, block)?.window;
}

/** The name of each window (tab) in a `session.view` result, by window id; empty when the output does not decode. */
export function tabsOf(standardOutput: string): ReadonlyMap<string, string> {
	const windows = Result.getOrUndefined(decodeSessionView(standardOutput))?.windows ?? [];

	return new Map(windows.flatMap((window) => window.label === undefined ? [] : [[window.window_id, window.label]]));
}

/**
 * The records of a `program_resume_records` result. A record's command is the one the program reported, which is
 * the one Rex rebuilt from it when it differs.
 */
export const resumeRecordsOf = decoder(
	Schema.decodeUnknownResult(ResumeRecords),
	({ records }): readonly ResumeRecord[] =>
		records.map((record) => ({
			program: record.program,
			command: record.reported_command ?? record.command,
			chosen: record.chosen === true,
			workingDirectory: record.cwd,
		})),
);

/**
 * The newest record in a `program_status` result: Ok(undefined) when no program reported, Err when the output does
 * not decode. Rex says to read an unknown state as idle.
 */
export const statusOf = decoder(Schema.decodeUnknownResult(ProgramStatus), ({ records }): AgentStatus | undefined => {
	const newest = records
		.map((record) => ({ record, updatedAt: Date.parse(record.updated_at) }))
		.reduce<{ record: (typeof records)[number]; updatedAt: number } | undefined>(
			(best, candidate) => best === undefined || candidate.updatedAt > best.updatedAt ? candidate : best,
			undefined,
		);

	if (newest === undefined)
		return undefined;

	const { record, updatedAt } = newest;

	return {
		state: isAgentState(record.state) ? record.state : "idle",
		updatedAt,
		app: record.app ?? record.effective_app,
		message: record.msg,
		waitingFor: record.kind,
	};
});

export const processOf = decoder(Schema.decodeUnknownResult(ProcessOutput), (information): ProcessInformation => ({
	foreground: information.foreground == null ? undefined : information.foreground.argv0 ?? information.foreground.name,
	exit: information.last_exit === null
		? undefined
		: { code: information.last_exit.exit_code, error: information.last_exit.error },
}));

export const portsOf = decoder(Schema.decodeUnknownResult(PortsOutput), (output): Ports => ({
	listeners: (output.ports ?? []).map((entry) => ({
		port: entry.port,
		address: entry.address,
		processIdentifier: entry.pid,
	})),
	isPartial: output.status === "partial",
}));

export const panesOf = decoder(Schema.decodeUnknownResult(BlockList), ({ blocks }): readonly Pane[] =>
	blocks.map((block) => ({
		block: block.block_id,
		label: block.label ?? "",
		window: block.window_id,
		isTerminal: block.creator_name === TERMINAL_CREATOR,
	})));

/** The window (the tab) `rex run --json` printed for a new tab, or undefined when its output has none. */
export function openedWindow(standardOutput: string): string | undefined {
	return Result.getOrUndefined(decodeRunWindow(standardOutput))?.window_id;
}

/** The block id `rex run --json` or `session.new_layer` printed, or undefined when its output has none. */
export function openedBlock(standardOutput: string): string | undefined {
	return Result.getOrUndefined(decodeRunOutput(standardOutput))?.block_ids[0];
}
