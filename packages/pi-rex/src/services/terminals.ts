import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import type {
	NoReplyYet,
	SessionNotFound,
	SessionUnreadable,
} from "~/configuration/errors";
import type {
	AgentStatus,
	Condition,
	Listener,
	Opened,
	Pane,
	PaneReply,
	ProcessInformation,
	Registry,
	Settle,
	Targeted,
	TerminalEnvironment,
	TerminalRequest,
	Turn,
} from "~/utilities/types";

import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { absurd } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";

import { RexCommandLine } from "./command-line";
import { DevenvHook } from "./devenv-hook";
import { lastReply } from "./last-reply";
import { SessionFiles } from "./session-files";
import {
	AgentNotReady,
	AmbiguousPane,
	InvalidRequest,
	LabelTaken,
	NoSessionReported,
	NoSuchPane,
	NotInRex,
	OpenUncertain,
	OwnPane,
	PromptNotStarted,
	PromptStalled,
	RexFailed,
	SeveralSessions,
	TabInUse,
	TabNotNamed,
	UnexpectedOutput,
	WaitTimedOut,
} from "~/configuration/errors";
import {
	DEFAULT_START_TIMEOUT_MILLISECONDS as DEFAULT_START_TIMEOUT,
	DEFAULT_TIMING,
	FULL_IDENTIFIER_MINIMUM_LENGTH,
	LIST_CONCURRENCY,
	MAXIMUM_LISTED_PANES,
	NOT_FOUND_EXIT_CODE,
	PI_PROGRAM,
	TAIL_LINES,
} from "~/configuration/settings";
import {
	callArguments,
	captureArguments,
	closeArguments,
	focusArguments,
	listArguments,
	moveArguments,
	openArguments,
	renameArguments,
	sendArguments,
	viewArguments,
	windowCloseArguments,
	windowRenameArguments,
} from "~/utilities/command-arguments";
import {
	openedBlock,
	openedWindow,
	panesOf,
	portsOf,
	processOf,
	resumeRecordsOf,
	statusOf,
	tabsOf,
	windowBlocksOf,
	windowOf,
} from "~/utilities/decoders";
import {
	describeCondition,
	describeLastReply,
	describeListeners,
	describeStatus,
	describeTab,
	matchingListeners,
} from "~/utilities/descriptions";
import { environmentFrom } from "~/utilities/environment";
import { lastLines, omittedNote } from "~/utilities/output";
import { findOpened, isBlockId, matchPane } from "~/utilities/panes";
import { parseResumeCommand } from "~/utilities/session-file";
import { stepTurn } from "~/utilities/turn";

export type TerminalError
	= | RexFailed
		| NotInRex
		| NoSuchPane
		| AmbiguousPane
		| OwnPane
		| LabelTaken
		| OpenUncertain
		| TabNotNamed
		| AgentNotReady
		| PromptNotStarted
		| TabInUse
		| InvalidRequest
		| UnexpectedOutput
		| WaitTimedOut
		| PromptStalled
		| NoSessionReported
		| SeveralSessions
		| SessionNotFound
		| SessionUnreadable
		| NoReplyYet;

/** Timing for waits; tests shorten it. */
export type Timing = {
	/** Between two polls of a waited-on terminal. */
	readonly pollMilliseconds: number;
	/** How long `send` with `wait` gives the agent to report the turn starting. */
	readonly stallMilliseconds: number;
};

/** A tool result: the text the model reads, and details for the transcript. */
export type Reply = AgentToolResult<Record<string, string | number | boolean | undefined>>;

/** The details without the entries that are undefined, so a reply names only what the call involved. */
function defined(details: Reply["details"]): Reply["details"] {
	return Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined));
}

export function reply(text: string, details: Reply["details"]): Reply {
	return { content: [{ type: "text", text }], details };
}

type WaitEnd
	= | { readonly kind: "Exited"; readonly exit: NonNullable<ProcessInformation["exit"]> }
		| { readonly kind: "Closed" }
		| { readonly kind: "Matched"; readonly line: string }
		| { readonly kind: "Reached"; readonly status: AgentStatus }
		| { readonly kind: "Listening"; readonly listeners: readonly Listener[] }
		| { readonly kind: "ExitedFirst"; readonly exit: NonNullable<ProcessInformation["exit"]> };

function describeExitError(error: string | undefined): string {
	return error === undefined ? "" : ` (${error})`;
}

function describeWaitEnd(label: string, end: WaitEnd, condition: Condition): string {
	switch (end.kind) {
		case "Exited":
			return `"${label}" exited ${end.exit.code}${describeExitError(end.exit.error)}.`;

		case "Closed":
			return `"${label}" closed; its exit status is gone with it.`;

		case "Matched":
			return `"${label}" shows ${describeCondition(condition)}: ${end.line}`;

		case "Reached":
			return `"${label}" is ${describeStatus(end.status)}.`;

		case "Listening":
			return [
				`"${label}" is listening on ${describeListeners(end.listeners)}.`,
				" Listening means bound; read it if the server compiles before serving.",
			].join("");

		case "ExitedFirst":
			return [
				`"${label}" exited ${end.exit.code}${describeExitError(end.exit.error)}`,
				` before ${describeCondition(condition)}; read the output for why.`,
			].join("");

		default:
			return absurd(end);
	}
}

function describePlacement(request: Extract<TerminalRequest, { kind: "Open" }>): string {
	switch (request.placement) {
		case "tab":
			return "tab";

		case "float":
			return "floating pane";

		default:
			return `pane (${request.placement})`;
	}
}

const NO_WINDOW = "rex run printed no window id.";

const isNotFound = (error: RexFailed): boolean => error.code === NOT_FOUND_EXIT_CODE;

/** A probe that ends the wait as Closed when the pane is gone. */
function closedWhenGone<Found>(probe: Effect.Effect<Found, RexFailed | UnexpectedOutput>) {
	return Effect.catchIf(
		probe,
		(error): error is RexFailed => error instanceof RexFailed && isNotFound(error),
		() => Effect.succeed<WaitEnd>({ kind: "Closed" }),
	);
}

/**
 * Runs requests against Rex and keeps the registry of terminals this session opened;
 * send and close resolve their target there only. One rex call per request, one per input for send.
 */
function makeTerminals(
	commandLine: RexCommandLine["Service"],
	environment: TerminalEnvironment,
	timing: Timing = DEFAULT_TIMING,
	sessionFiles: SessionFiles["Service"] = SessionFiles.local,
	devenvHook: DevenvHook["Service"] = DevenvHook.never,
) {
	const decoded = <Decoded>(
		commandArguments: readonly string[],
		decode: (standardOutput: string) => Result.Result<Decoded, string>,
	) =>
		Effect.flatMap(commandLine.run(commandArguments), (standardOutput) =>
			Result.match(decode(standardOutput), {
				onFailure: (reason) => Effect.fail(new UnexpectedOutput({ commandArguments, reason })),
				onSuccess: Effect.succeed,
			}));

	const statusOfBlock = (block: string) => decoded(callArguments(block, "program_status"), statusOf);
	const processOfBlock = (block: string) => decoded(callArguments(block, "process"), processOf);
	const portsOfBlock = (block: string) => decoded(callArguments(block, "ports"), portsOf);
	const screen = (block: string) => commandLine.run(captureArguments(block));

	const tail = (block: string) =>
		Effect.map(screen(block), (text) => {
			const shown = lastLines(text, TAIL_LINES);

			return shown.cutFrom === undefined ? shown.text : omittedNote(shown) + shown.text;
		});

	/**
	 * Polls `probe` every pollMilliseconds until it yields a value or `timeoutMilliseconds`
	 * passes (undefined then). Bounded by the deadline; Pi's abort interrupts the sleep.
	 */
	const poll = <Hit, Failure>(probe: Effect.Effect<Hit | undefined, Failure>, timeoutMilliseconds: number) =>
		Effect.gen(function* () {
			const deadline = (yield* Clock.currentTimeMillis) + timeoutMilliseconds;

			while (true) {
				const hit = yield* probe;

				if (hit !== undefined)
					return hit;

				if ((yield* Clock.currentTimeMillis) >= deadline)
					return undefined;

				yield* Effect.sleep(timing.pollMilliseconds);
			}
		});

	/** Polls the agent's status after an input until the turn settles (see `Turn`). */
	const settleTurn = (target: Opened, settle: Settle, lastReportAt: number) =>
		Effect.gen(function* () {
			let turn: Turn = { kind: "Sent" };
			let last: AgentStatus | undefined;

			const stallAt = (yield* Clock.currentTimeMillis) + timing.stallMilliseconds;

			const probe = Effect.gen(function* () {
				last = yield* statusOfBlock(target.block);

				if (turn.kind === "Settled" || turn.kind === "Stalled")
					return turn;

				const now = yield* Clock.currentTimeMillis;

				turn = stepTurn(turn, last, { states: settle.states, sentAt: lastReportAt, isPastStall: now >= stallAt });

				return turn.kind === "Settled" || turn.kind === "Stalled" ? turn : undefined;
			});

			const end = yield* poll(probe, settle.timeoutMilliseconds);

			if (end === undefined) {
				return yield* new WaitTimedOut({
					action: "send",
					label: target.label,
					awaited: `state ${settle.states.join(" or ")}`,
					seconds: settle.timeoutMilliseconds / 1000,
					last: describeStatus(last),
				});
			}

			if (end.kind === "Stalled") {
				return yield* new PromptStalled({
					label: target.label,
					seconds: timing.stallMilliseconds / 1000,
					last: describeStatus(last),
				});
			}

			return end.status;
		});

	return Effect.gen(function* () {
		const registry = yield* Ref.make<Registry>(new Map());

		/**
		 * The pane `target` names: a terminal this session opened (by label or id), else a pane in Pi's session as
		 * the rex CLI reads targets (id, id ending, label). A full block id outside the session passes through.
		 * One `rex block ls` call when the registry misses.
		 */
		const resolve = (action: Targeted, target: string) =>
			Effect.gen(function* () {
				const found = findOpened(yield* Ref.get(registry), target);

				if (found !== undefined)
					return found;

				if (environment.here === undefined) {
					if (isBlockId(target))
						return { block: target, label: target };

					return yield* new NoSuchPane({ action, target, panes: [] });
				}

				const panes: readonly Pane[] = yield* decoded(listArguments(environment.here), panesOf);
				const match = matchPane(panes, target);

				switch (match.kind) {
					case "Found":
						return { block: match.pane.block, label: match.pane.label || match.pane.block };

					case "Ambiguous":
						return yield* new AmbiguousPane({ action, target, panes: match.panes });

					case "None":
						if (isBlockId(target) && target.length > FULL_IDENTIFIER_MINIMUM_LENGTH)
							return { block: target, label: target };

						return yield* new NoSuchPane({ action, target, panes });

					default:
						return absurd<never>(match);
				}
			});

		/** What the last poll of a wait saw, for the error when the wait runs out. */
		type Progress = { last: string };

		const probeExit = (target: Opened, progress: Progress) =>
			processOfBlock(target.block).pipe(
				Effect.map((information): WaitEnd | undefined => {
					progress.last = information.foreground === undefined ? "running" : `running ${information.foreground}`;

					return information.exit === undefined ? undefined : { kind: "Exited", exit: information.exit };
				}),
				closedWhenGone,
			);

		const probeOutput = (target: Opened, pattern: RegExp, progress: Progress) =>
			Effect.map(screen(target.block), (text): WaitEnd | undefined => {
				const match = pattern.exec(text);

				progress.last = "no match";

				if (match === null)
					return undefined;

				const start = text.lastIndexOf("\n", match.index) + 1;
				const end = text.indexOf("\n", match.index);

				return { kind: "Matched", line: text.slice(start, end === -1 ? undefined : end) };
			});

		const probeState = (target: Opened, states: readonly string[], progress: Progress) =>
			Effect.map(statusOfBlock(target.block), (status): WaitEnd | undefined => {
				progress.last = describeStatus(status);

				return status !== undefined && states.includes(status.state) ? { kind: "Reached", status } : undefined;
			});

		const probeStateOrExit = (target: Opened, states: readonly string[], progress: Progress) =>
			closedWhenGone(
				Effect.all([statusOfBlock(target.block), processOfBlock(target.block)]).pipe(
					Effect.map(([status, information]): WaitEnd | undefined => {
						progress.last = describeStatus(status);

						if (information.exit !== undefined)
							return { kind: "Exited", exit: information.exit };

						return status !== undefined && states.includes(status.state) ? { kind: "Reached", status } : undefined;
					}),
				),
			);

		const probePort = (target: Opened, port: number | "any", progress: Progress) =>
			Effect.all([portsOfBlock(target.block), processOfBlock(target.block)]).pipe(
				Effect.map(([ports, information]): WaitEnd | undefined => {
					if (matchingListeners(ports, port).length > 0)
						return { kind: "Listening", listeners: ports.listeners };

					if (information.exit !== undefined)
						return { kind: "ExitedFirst", exit: information.exit };

					const seen = `listening on ${describeListeners(ports.listeners)}`;

					progress.last = ports.isPartial
						? `${seen}; Rex could not look at every process, so the port may be open`
						: seen;

					return undefined;
				}),
				closedWhenGone,
			);

		const probeCondition = (
			target: Opened,
			condition: Condition,
			progress: Progress,
		): Effect.Effect<WaitEnd | undefined, TerminalError> => {
			switch (condition.kind) {
				case "Exit":
					return probeExit(target, progress);

				case "Output":
					return probeOutput(target, condition.pattern, progress);

				case "State":
					return probeState(target, condition.states, progress);

				case "Port":
					return probePort(target, condition.port, progress);

				case "StateOrExit":
					return probeStateOrExit(target, condition.states, progress);

				default:
					return absurd(condition);
			}
		};

		const waitFor = (target: Opened, condition: Condition, timeoutMilliseconds: number) =>
			Effect.gen(function* () {
				const progress: Progress = { last: "nothing yet" };
				const end = yield* poll(probeCondition(target, condition, progress), timeoutMilliseconds);

				if (end === undefined) {
					return yield* new WaitTimedOut({
						action: "wait",
						label: target.label,
						awaited: describeCondition(condition),
						seconds: timeoutMilliseconds / 1000,
						last: progress.last,
					});
				}

				return end;
			});

		/**
		 * The last reply of the agent in a pane, read from its session file. The pane names its session itself: Pi
		 * reports the command that resumes it to Rex (OSC 7577), and Rex lists it as `program_resume_records`.
		 */
		const lastReplyOfPane = (target: string) =>
			Effect.gen(function* () {
				const pane = yield* resolveOther("reply", target);
				const recordsArguments = callArguments(pane.block, "program_resume_records");

				const [status, records] = yield* Effect.all([
					statusOfBlock(pane.block),
					decoded(recordsArguments, resumeRecordsOf),
				]);

				const sessions = records.filter((record) => record.program === PI_PROGRAM);
				const [first, ...more] = sessions;

				if (first === undefined) {
					return yield* new NoSessionReported({
						label: pane.label,
						block: pane.block,
						programs: records.map((record) => record.program),
					});
				}

				// Rex holds one command per process; with several, only the one it would resume is the agent in front.
				const [record, ...others] = more.length === 0 ? [first] : sessions.filter((candidate) => candidate.chosen);

				if (record === undefined || others.length > 0) {
					return yield* new SeveralSessions({
						label: pane.label,
						block: pane.block,
						sessions: sessions.map((candidate) => candidate.command.join(" ")),
					});
				}

				const command = yield* Effect.fromResult(parseResumeCommand(record.command)).pipe(
					Effect.mapError((reason) => new UnexpectedOutput({ commandArguments: recordsArguments, reason })),
				);

				const { sessions: storage } = environment;
				const found = yield* lastReply(sessionFiles, storage, pane.label, command, record.workingDirectory);

				return {
					label: pane.label,
					block: pane.block,
					status,
					session: found.session,
					file: found.file,
					timestamp: found.reply.timestamp,
					stopReason: found.reply.stopReason,
					body: describeLastReply(found.reply, found.file, status?.state),
				} satisfies PaneReply;
			});

		/** Like `resolve`, refusing Pi's own pane. */
		const resolveOther = (action: "send" | "rename" | "close" | "move" | "reply", target: string) =>
			Effect.gen(function* () {
				const found = yield* resolve(action, target);

				if (found.block === environment.here?.block)
					return yield* new OwnPane({ action, block: found.block });

				return found;
			});

		const forget = (block: string) =>
			Ref.update(registry, (current) => new Map([...current].filter(([identifier]) => identifier !== block)));

		/**
		 * Waits for the agent in a new pane to report idle, types `prompt` and presses enter, then waits for the agent
		 * to report anything newer than its idle status (the turn started, however short it was) within the stall time
		 * of `send` with `wait`. The pane stays open
		 * when this fails, and the errors say so.
		 */
		const startAgent = (entry: Opened, prompt: string, startTimeoutMilliseconds: number) =>
			Effect.gen(function* () {
				const ready = yield* waitFor(entry, { kind: "State", states: ["idle"] }, startTimeoutMilliseconds).pipe(
					Effect.catchTag("WaitTimedOut", (error) =>
						Effect.fail(new AgentNotReady({
							label: entry.label,
							block: entry.block,
							seconds: startTimeoutMilliseconds / 1000,
							last: error.last,
						}))),
				);

				const idleReportAt = ready.kind === "Reached" ? ready.status.updatedAt : 0;

				yield* commandLine.run(sendArguments(entry.block, { kind: "Text", text: prompt }));
				yield* commandLine.run(sendArguments(entry.block, { kind: "Keys", keys: ["enter"] }));

				let last: AgentStatus | undefined;

				const started = yield* poll(
					Effect.map(statusOfBlock(entry.block), (status) => {
						last = status;

						return status !== undefined && status.updatedAt > idleReportAt ? status : undefined;
					}),
					timing.stallMilliseconds,
				);

				if (started === undefined) {
					return yield* new PromptNotStarted({
						label: entry.label,
						block: entry.block,
						seconds: timing.stallMilliseconds / 1000,
						last: describeStatus(last),
					});
				}
			});

		/**
		 * Closes the tab that holds `target`. A tab with other panes closes only with `force`, since closing it ends
		 * their programs; a tab that holds Pi's own pane never closes, since that ends this session.
		 */
		const closeTab = (targetName: string, force: boolean) =>
			Effect.gen(function* () {
				const here = environment.here;

				if (here === undefined)
					return yield* new NotInRex({ action: "close" });

				const target = yield* resolve("close", targetName);
				const viewArgumentsOfSession = viewArguments(here);
				const holding = windowBlocksOf(yield* commandLine.run(viewArgumentsOfSession), target.block);

				if (holding === undefined) {
					return yield* new UnexpectedOutput({
						commandArguments: viewArgumentsOfSession,
						reason: `${target.block} is in no window of the session`,
					});
				}

				const others = holding.blocks.filter((block) => block !== target.block);

				if (holding.blocks.includes(here.block))
					return yield* new TabInUse({ label: target.label, block: target.block, reason: "own", others: [] });

				if (others.length > 0 && !force) {
					const panes: readonly Pane[] = yield* decoded(listArguments(here), panesOf);
					const names = others.map((block) => panes.find((pane) => pane.block === block)?.label || block);

					return yield* new TabInUse({ label: target.label, block: target.block, reason: "others", others: names });
				}

				const closed = yield* commandLine.run(windowCloseArguments(here.session, holding.window)).pipe(
					Effect.as(true),
					Effect.catchIf(isNotFound, () => Effect.succeed(false)),
				);

				yield* Effect.forEach(holding.blocks, forget, { discard: true });

				const more = others.length === 0 ? "" : ` with ${others.length} other pane${others.length === 1 ? "" : "s"}`;

				return reply(
					closed ? `Closed the tab of "${target.label}"${more}.` : `The tab of "${target.label}" was already closed.`,
					{ ...target, tab: true },
				);
			});

		const run = Effect.fn("rex.request")(function* (request: TerminalRequest) {
			yield* Effect.annotateCurrentSpan({ "rex.action": request.kind });

			switch (request.kind) {
				case "Open": {
					if (environment.here === undefined)
						return yield* new NotInRex({ action: "open" });

					const taken = findOpened(yield* Ref.get(registry), request.label);

					if (taken !== undefined)
						return yield* new LabelTaken({ label: request.label, block: taken.block });

					// A split lands beside the anchor pane when there is one, else beside Pi's own pane.
					const anchor = request.anchor === undefined ? undefined : yield* resolve("open", request.anchor);
					const beside = anchor === undefined ? environment.here : { ...environment.here, block: anchor.block };

					// A float lands over Pi's window, not whichever one the user is viewing.
					const window = request.placement === "float"
						? windowOf(yield* commandLine.run(viewArguments(environment.here)), environment.here.block)
						: undefined;

					const devenvActivated = request.program.kind === "Command" && (yield* devenvHook.activates(request.cwd));

					const standardOutput = yield* commandLine.run(
						openArguments(request, beside, environment.shell, window, environment.inherited, devenvActivated),
					);

					const block = openedBlock(standardOutput);

					if (block === undefined)
						return yield* new OpenUncertain({ label: request.label, standardOutput });

					const entry: Opened = { block, label: request.label };

					yield* Ref.update(registry, (current) => new Map([...current, [block, entry]]));

					// The terminal is open and tracked by now, so a tab that cannot be named is reported as such.
					if (request.tab !== undefined) {
						const tab = request.tab;
						const tabWindow = openedWindow(standardOutput);

						if (tabWindow === undefined)
							return yield* new TabNotNamed({ label: request.label, block, tab, reason: NO_WINDOW });

						const renamed = windowRenameArguments(environment.here.session, tabWindow, tab);

						yield* commandLine.run(renamed).pipe(
							Effect.mapError((error) => new TabNotNamed({ label: request.label, block, tab, reason: error.message })),
						);
					}

					if (request.prompt !== undefined)
						yield* startAgent(entry, request.prompt, request.startTimeoutMilliseconds ?? DEFAULT_START_TIMEOUT);

					const view = request.focus ? "focused" : "in the background";
					const next = anchor === undefined ? "" : ` beside "${anchor.label}"`;
					const named = request.tab === undefined ? "" : ` Its tab is named "${request.tab}".`;
					const prompted = request.prompt === undefined ? "" : " Its agent took the prompt and started a turn.";

					return reply(
						[
							`Opened ${describePlacement(request)} "${request.label}" (${block})${next} in ${request.cwd}, ${view}.`,
							`${named}${prompted} Pass block "${request.label}" to read, send or close.`,
						].join(""),
						defined({
							...entry,
							placement: request.placement,
							tab: request.tab,
							anchor: anchor?.block,
							prompted: request.prompt === undefined ? undefined : true,
						}),
					);
				}

				case "Read": {
					const { block } = yield* resolve("read", request.target);
					const shown = lastLines(yield* screen(block), request.lines);

					return reply(omittedNote(shown) + shown.text, { block, omitted: shown.omitted });
				}

				case "Reply": {
					const found = yield* lastReplyOfPane(request.target);
					const when = found.timestamp === undefined ? "" : ` from ${found.timestamp}`;

					return reply(
						[
							`"${found.label}" (${found.block}): ${describeStatus(found.status)}.`,
							` Last reply${when} (session ${found.session}):\n\n${found.body}`,
						].join(""),
						defined({
							block: found.block,
							label: found.label,
							state: found.status?.state,
							session: found.session,
							file: found.file,
							timestamp: found.timestamp,
							stopReason: found.stopReason,
						}),
					);
				}

				case "Send": {
					const target = yield* resolveOther("send", request.target);
					const settle = request.settle;
					const before = settle === undefined ? undefined : yield* statusOfBlock(target.block);
					const lastReportAt = before?.updatedAt ?? 0;

					for (const input of request.inputs)
						yield* commandLine.run(sendArguments(target.block, input));

					if (settle === undefined)
						return reply(`Sent to "${target.label}". Read it to see the effect.`, { ...target });

					const status = yield* settleTurn(target, settle, lastReportAt);
					const text = yield* tail(target.block);

					return reply(
						`"${target.label}" settled: ${describeStatus(status)}. Last ${TAIL_LINES} lines:\n${text}`,
						{ ...target, state: status.state },
					);
				}

				case "Wait": {
					const target = yield* resolve("wait", request.target);
					const end = yield* waitFor(target, request.condition, request.timeoutMilliseconds);
					const head = describeWaitEnd(target.label, end, request.condition);

					if (end.kind === "Closed") {
						yield* forget(target.block);

						return reply(head, { ...target, end: end.kind });
					}

					const text = yield* tail(target.block);
					const exit = end.kind === "Exited" || end.kind === "ExitedFirst" ? end.exit.code : undefined;

					return reply(`${head} Last ${TAIL_LINES} lines:\n${text}`, defined({ ...target, end: end.kind, exit }));
				}

				case "Status": {
					const target = yield* resolve("status", request.target);

					const [status, information] = yield* Effect.all([
						statusOfBlock(target.block),
						processOfBlock(target.block),
					]);

					const program = information.exit === undefined
						? `running ${information.foreground ?? "(unknown)"}`
						: `exited ${information.exit.code}`;

					return reply(
						`"${target.label}" (${target.block}): ${describeStatus(status)}; ${program}.`,
						{ ...target, state: status?.state, foreground: information.foreground, exit: information.exit?.code },
					);
				}

				case "List": {
					if (environment.here === undefined)
						return yield* new NotInRex({ action: "list" });

					const here = environment.here;
					const panes = yield* decoded(listArguments(here), panesOf);
					const mine = yield* Ref.get(registry);
					const shown = panes.slice(0, MAXIMUM_LISTED_PANES);

					// Tab names are a convenience: a view that cannot be had leaves them out instead of failing the list.
					const tabs = yield* commandLine.run(viewArguments(here)).pipe(
						Effect.map(tabsOf),
						Effect.orElseSucceed(() => new Map<string, string>()),
					);

					const lines = yield* Effect.forEach(shown, (pane) =>
						Effect.gen(function* () {
							const status = pane.isTerminal ? yield* statusOfBlock(pane.block) : undefined;
							const ours = mine.get(pane.block);
							const who = pane.block === here.block ? " (this Pi)" : ours === undefined ? "" : " (opened here)";
							const label = ours?.label ?? pane.label;
							const tab = describeTab(pane.window === undefined ? undefined : tabs.get(pane.window), label);

							return `- ${label} ${pane.block}${tab}${who}: ${describeStatus(status)}`;
						}), { concurrency: LIST_CONCURRENCY });

					const more = panes.length > shown.length ? `\n[${panes.length - shown.length} more panes not shown]` : "";

					return reply(`${panes.length} panes in this session:\n${lines.join("\n")}${more}`, { count: panes.length });
				}

				case "Rename": {
					// Naming Pi's own tab is fine; renaming Pi's own pane is not.
					const target = request.label === undefined
						? yield* resolve("rename", request.target)
						: yield* resolveOther("rename", request.target);

					const label = request.label;

					const taken = label === undefined ? undefined : findOpened(yield* Ref.get(registry), label);

					if (label !== undefined && taken !== undefined && taken.block !== target.block)
						return yield* new LabelTaken({ label, block: taken.block });

					if (label !== undefined)
						yield* commandLine.run(renameArguments(target.block, label));

					const entry: Opened = { block: target.block, label: label ?? target.label };

					if (label !== undefined)
						yield* Ref.update(registry, (current) => new Map([...current, [target.block, entry]]));

					if (request.tab !== undefined) {
						const tab = request.tab;

						if (environment.here === undefined)
							return yield* new NotInRex({ action: "rename" });

						const viewArgumentsOfSession = viewArguments(environment.here);
						const window = windowOf(yield* commandLine.run(viewArgumentsOfSession), target.block);

						if (window === undefined) {
							return yield* new UnexpectedOutput({
								commandArguments: viewArgumentsOfSession,
								reason: `${target.block} is in no window of the session`,
							});
						}

						yield* commandLine.run(windowRenameArguments(environment.here.session, window, tab));
					}

					const renamedPane = label === undefined ? "" : `Renamed "${target.label}" to "${label}"`;

					const renamedTab = request.tab === undefined
						? ""
						: `${label === undefined ? `Renamed the tab of "${target.label}"` : " and its tab"} to "${request.tab}"`;

					return reply(`${renamedPane}${renamedTab}.`, defined({ ...entry, tab: request.tab }));
				}

				case "Focus": {
					const target = yield* resolve("focus", request.target);

					yield* commandLine.run(focusArguments(target.block));

					return reply(`Focused "${target.label}".`, { ...target });
				}

				case "Move": {
					const here = environment.here;

					if (here === undefined)
						return yield* new NotInRex({ action: "move" });

					const target = yield* resolveOther("move", request.target);
					const anchor = yield* resolve("move", request.anchor);

					if (target.block === anchor.block)
						return yield* new InvalidRequest({ action: "move", reason: "block and anchor name the same pane." });

					yield* commandLine.run(moveArguments(here.session, target.block, request.placement, anchor.block));

					const side = request.placement === "right" ? "to the right of" : "below";

					return reply(`Moved "${target.label}" ${side} "${anchor.label}".`, {
						...target,
						anchor: anchor.block,
						placement: request.placement,
					});
				}

				case "Close": {
					if (request.tab === true)
						return yield* closeTab(request.target, request.force === true);

					const target = yield* resolveOther("close", request.target);

					const closed = yield* commandLine.run(closeArguments(target.block)).pipe(
						Effect.as(true),
						Effect.catchIf(isNotFound, () => Effect.succeed(false)),
					);

					yield* forget(target.block);

					return reply(closed ? `Closed "${target.label}".` : `"${target.label}" was already closed.`, { ...target });
				}

				default:
					return absurd<never>(request);
			}
		});

		const status = (target: string) => Effect.flatMap(resolve("status", target), (pane) => statusOfBlock(pane.block));

		return Terminals.of({ run, status, lastReply: lastReplyOfPane });
	});
}

export class Terminals extends Context.Service<Terminals, {
	readonly run: (request: TerminalRequest) => Effect.Effect<Reply, TerminalError>;
	/** The status the program in a pane last reported, undefined when it reported none. */
	readonly status: (target: string) => Effect.Effect<AgentStatus | undefined, TerminalError>;
	/**
	 * The last reply of the agent in a pane, as the `reply` action gives it, for callers that need the reply apart
	 * from the words around it. Fails for Pi's own pane and for a pane that reported no Pi session.
	 */
	readonly lastReply: (target: string) => Effect.Effect<PaneReply, TerminalError>;
}>()("rex/Terminals") {
	public static readonly make = makeTerminals;

	public static readonly layer = Layer.effect(
		Terminals,
		Effect.all([RexCommandLine, SessionFiles, DevenvHook]).pipe(
			Effect.flatMap(([commandLine, files, devenvHook]) =>
				Terminals.make(commandLine, environmentFrom(process.env), DEFAULT_TIMING, files, devenvHook)),
		),
	).pipe(Layer.provide(Layer.mergeAll(RexCommandLine.layer, SessionFiles.layer, DevenvHook.layer)));
}
