import type { SessionFiles } from "~/services/session-files";
import type { Settle, TerminalEnvironment, TerminalRequest } from "~/utilities/types";

import { Buffer } from "node:buffer";

import { assert, describe, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import {
	AgentNotReady,
	AmbiguousPane,
	InvalidRequest,
	LabelTaken,
	NoReplyYet,
	NoSessionReported,
	NoSuchPane,
	NotInRex,
	OpenUncertain,
	OwnPane,
	PromptNotStarted,
	PromptStalled,
	RexFailed,
	SessionNotFound,
	SeveralSessions,
	TabInUse,
	TabNotNamed,
	UnexpectedOutput,
	WaitTimedOut,
} from "~/configuration/errors";
import { SETTLED_STATES } from "~/configuration/settings";
import { RexCommandLine } from "~/services/command-line";
import { DevenvHook } from "~/services/devenv-hook";
import { Terminals } from "~/services/terminals";
import { environmentFrom } from "~/utilities/environment";

const environment: TerminalEnvironment = {
	here: { session: "session:s", block: "block:pi" },
	shell: "/bin/zsh",
	inherited: {},
	sessions: { agentDirectory: "/agent", sessionDirectory: undefined },
};

function textOf(result: { readonly content: readonly { readonly type: string }[] }) {
	return result.content.map((block) => ("text" in block ? String(block.text) : "")).join("");
}

/** The typed failure `exit` ended with; throws when it succeeded or died. */
function failure<Success, Failure>(exit: Exit.Exit<Success, Failure>): Failure {
	if (Exit.isSuccess(exit))
		throw new Error("succeeded");

	return Option.getOrThrowWith(Cause.findErrorOption(exit.cause), () => new Error("not a typed failure"));
}

type Calls = Ref.Ref<readonly (readonly string[])[]>;

/** A command line that records each call and answers by subcommand; `close` fails as not found for `missing`. */
function fakeCommandLine(calls: Calls, missing: ReadonlySet<string> = new Set(), tabRenameFails = false) {
	return RexCommandLine.of({
		run: (commandArguments) =>
			Effect.gen(function* () {
				yield* Ref.update(calls, (all) => [...all, commandArguments]);

				const [command = ""] = commandArguments;

				switch (command) {
					case "run":
						return `{"window_id":"window:w","block_ids":["block:new"],"revision":1}`;

					case "api":
						return commandArguments[4] === "session.view"
							? JSON.stringify({
									windows: [
										{ window_id: "window:pi", layers: [{ blocks: [{ block_id: "block:pi" }] }] },
										{
											window_id: "window:logs",
											layers: [{ blocks: [{ block_id: "block:aaaa7460d8" }, { block_id: "block:bbbb7460d8" }] }],
										},
										{ window_id: "window:w", layers: [{ blocks: [{ block_id: "block:new" }] }] },
									],
								})
							: `{"layer_id":"layer:l","block_ids":["block:float"],"revision":1}`;

					case "capture":
						return "one\ntwo\nthree\n";

					case "window":
						if (tabRenameFails)
							return yield* new RexFailed({ commandArguments, code: 3, standardError: "no window", killed: false });

						return "";

					case "block":
						if (commandArguments[1] === "ls") {
							return JSON.stringify({
								blocks: [
									{ block_id: "block:pi", label: "shell", creator_name: "com.superlogical.terminal" },
									{ block_id: "block:aaaa7460d8", label: "logs", creator_name: "com.superlogical.terminal" },
									{ block_id: "block:bbbb7460d8", label: "logs2", creator_name: "com.superlogical.terminal" },
								],
							});
						}

						if (missing.has(commandArguments[2] ?? ""))
							return yield* new RexFailed({ commandArguments, code: 3, standardError: "not found", killed: false });

						return "";

					default:
						return "";
				}
			}),
	});
}

function setup(options: {
	readonly environment?: TerminalEnvironment;
	readonly missing?: ReadonlySet<string>;
	readonly tabRenameFails?: boolean;
} = {}) {
	return Effect.gen(function* () {
		const calls = yield* Ref.make<readonly (readonly string[])[]>([]);
		const commandLine = fakeCommandLine(calls, options.missing, options.tabRenameFails);
		const terminals = yield* Terminals.make(commandLine, options.environment ?? environment);

		return { calls, run: terminals.run };
	});
}

const open: TerminalRequest = {
	kind: "Open",
	program: { kind: "Shell" },
	cwd: "/repo",
	label: "dev",
	placement: "tab",
	focus: false,
};

describe("Terminals open with the devenv hook", () => {
	const activating = (asked: string[]) =>
		DevenvHook.of({ activates: (directory) => Effect.sync(() => void asked.push(directory)).pipe(Effect.as(true)) });

	it.effect("wraps a command when the hook activates in the directory", () =>
		Effect.gen(function* () {
			const calls = yield* Ref.make<readonly (readonly string[])[]>([]);
			const asked: string[] = [];
			const commandLine = fakeCommandLine(calls);
			const terminals = yield* Terminals.make(commandLine, environment, undefined, undefined, activating(asked));

			yield* terminals.run({ ...open, program: { kind: "Command", command: "echo hi" } });

			const [run = []] = yield* Ref.get(calls);

			assert.deepStrictEqual(asked, ["/repo"]);
			assert.includeMembers([...run], ["_DEVENV_HOOK_ACTIVATED=/repo"]);
			assert.deepStrictEqual(run.slice(-6), ["devenv", "shell", "--", "/bin/zsh", "-c", "echo hi"]);
		}));

	it.effect("does not ask for a plain shell and leaves its arguments alone", () =>
		Effect.gen(function* () {
			const calls = yield* Ref.make<readonly (readonly string[])[]>([]);
			const asked: string[] = [];
			const commandLine = fakeCommandLine(calls);
			const terminals = yield* Terminals.make(commandLine, environment, undefined, undefined, activating(asked));

			yield* terminals.run(open);

			const [run = []] = yield* Ref.get(calls);

			assert.deepStrictEqual(asked, []);
			assert.notInclude([...run], "devenv");
		}));

	it.effect("leaves a command alone when the hook does not activate", () =>
		Effect.gen(function* () {
			const calls = yield* Ref.make<readonly (readonly string[])[]>([]);
			const terminals = yield* Terminals.make(fakeCommandLine(calls), environment);

			yield* terminals.run({ ...open, program: { kind: "Command", command: "echo hi" } });

			const [run = []] = yield* Ref.get(calls);

			assert.deepStrictEqual(run.slice(-5), ["--keep-open", "--", "/bin/zsh", "-c", "echo hi"]);
		}));
});

describe("Terminals", () => {
	it.effect("tracks an opened terminal by label for send and close", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();

			yield* run(open);

			yield* run({
				kind: "Send",
				target: "dev",
				inputs: [{ kind: "Text", text: "ls" }, { kind: "Keys", keys: ["enter"] }],
				settle: undefined,
			});

			const closed = yield* run({ kind: "Close", target: "dev" });

			assert.deepStrictEqual((yield* Ref.get(calls)).slice(1), [
				["send", "-b", "block:new", "--", "ls"],
				["send-key", "-b", "block:new", "--", "enter"],
				["block", "close", "block:new"],
			]);

			assert.deepStrictEqual(closed.content, [{ type: "text", text: `Closed "dev".` }]);

			// Closed terminals leave the registry, so the label no longer resolves.
			assert.instanceOf(failure(yield* Effect.exit(run({ kind: "Close", target: "dev" }))), NoSuchPane);
		}));

	it.effect("refuses send, rename and close on Pi's own pane, by label or id", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();

			const requests: readonly TerminalRequest[] = [
				{ kind: "Send", target: "shell", inputs: [{ kind: "Text", text: "exit" }], settle: undefined },
				{ kind: "Rename", target: "block:pi", label: "x" },
				{ kind: "Close", target: "pi" },
			];

			for (const request of requests)
				assert.instanceOf(failure(yield* Effect.exit(run(request))), OwnPane);

			const changed = (yield* Ref.get(calls)).some(
				(entry) => entry[0] === "send" || entry[1] === "close" || entry[1] === "rename",
			);

			assert.isFalse(changed);
		}));

	it.effect("reaches a pane it did not open by label or id ending, as the rex CLI does", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();

			yield* run({ kind: "Close", target: "logs" });
			yield* run({ kind: "Close", target: "block:aaaa7460d8" });
			yield* run({ kind: "Read", target: "a7460d8", lines: 1 });

			const touched = (yield* Ref.get(calls)).filter((entry) => entry[0] !== "block" || entry[1] !== "ls");

			assert.deepStrictEqual(touched, [
				["block", "close", "block:aaaa7460d8"],
				["block", "close", "block:aaaa7460d8"],
				["capture", "-b", "block:aaaa7460d8", "--trim", "--unwrap"],
			]);
		}));

	it.effect("names the session's panes when a target matches none, and asks for a full id for several", () =>
		Effect.gen(function* () {
			const { run } = yield* setup();
			const none = failure(yield* Effect.exit(run({ kind: "Read", target: "nope", lines: 1 })));

			assert.instanceOf(none, NoSuchPane);
			assert.include(none.message, "logs block:aaaa7460d8");
			assert.instanceOf(failure(yield* Effect.exit(run({ kind: "Close", target: "7460d8" }))), AmbiguousPane);
		}));

	it.effect("passes a full block id from another session through", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const identifier = "block:01a25266-f033-776a-a856-a16d7c7460d8";

			yield* run({ kind: "Close", target: identifier });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1), ["block", "close", identifier]);
		}));

	it.effect("floats over Pi's window, then tracks the float like any terminal", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const opened = yield* run({ ...open, placement: "float" });

			assert.deepStrictEqual(opened.details, { block: "block:float", label: "dev", placement: "float" });

			yield* run({ kind: "Close", target: "dev" });

			const all = yield* Ref.get(calls);

			assert.deepStrictEqual(all[0], ["api", "call", "-s", "session:s", "session.view"]);
			assert.include(all[1]?.[5] ?? "", `"window_id":"window:pi"`);
			assert.deepStrictEqual(all[2], ["block", "close", "block:float"]);
		}));

	it.effect("rejects a second terminal with a taken label", () =>
		Effect.gen(function* () {
			const { run } = yield* setup();

			yield* run(open);

			assert.instanceOf(failure(yield* Effect.exit(run(open))), LabelTaken);
		}));

	it.effect("reports a terminal closed elsewhere as already closed, and forgets it", () =>
		Effect.gen(function* () {
			const { run } = yield* setup({ missing: new Set(["block:new"]) });

			yield* run(open);

			const closed = yield* run({ kind: "Close", target: "dev" });

			assert.deepStrictEqual(closed.content, [{ type: "text", text: `"dev" was already closed.` }]);
		}));

	it.effect("cannot open outside a Rex terminal", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup({ environment: environmentFrom({ SHELL: "/bin/zsh" }) });

			assert.instanceOf(failure(yield* Effect.exit(run(open))), NotInRex);
			assert.deepStrictEqual(yield* Ref.get(calls), []);
		}));

	it.effect("tells what was opened and where", () =>
		Effect.gen(function* () {
			const { run } = yield* setup();
			const opened = yield* run({ ...open, placement: "right", focus: true });

			assert.strictEqual(
				textOf(opened),
				`Opened pane (right) "dev" (block:new) in /repo, focused. Pass block "dev" to read, send or close.`,
			);
		}));

	it.effect("names the new tab through its window, and tells where the name went", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const opened = yield* run({ ...open, label: "A1", tab: "Wave 1" });

			assert.deepStrictEqual((yield* Ref.get(calls)).slice(1), [
				["window", "rename", "-s", "session:s", "window:w", "Wave 1"],
			]);

			assert.strictEqual(
				textOf(opened),
				[
					"Opened tab \"A1\" (block:new) in /repo, in the background.",
					" Its tab is named \"Wave 1\". Pass block \"A1\" to read, send or close.",
				].join(""),
			);

			assert.deepStrictEqual(opened.details, { block: "block:new", label: "A1", placement: "tab", tab: "Wave 1" });
		}));

	it.effect("keeps the terminal tracked when its tab cannot be named, and says so", () =>
		Effect.gen(function* () {
			const { run } = yield* setup({ tabRenameFails: true });
			const error = failure(yield* Effect.exit(run({ ...open, tab: "Wave 1" })));

			assert.instanceOf(error, TabNotNamed);
			assert.include(error.message, "opened \"dev\" (block:new), but could not name its tab \"Wave 1\"");

			// The terminal exists, so it must answer to its label.
			const closed = yield* run({ kind: "Close", target: "dev" });

			assert.deepStrictEqual(closed.content, [{ type: "text", text: `Closed "dev".` }]);
		}));

	it.effect("splits beside the anchor pane instead of Pi's own, which can be in another tab", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const opened = yield* run({ ...open, label: "A2", placement: "below", anchor: "logs" });
			const runCall = (yield* Ref.get(calls)).find((entry) => entry[0] === "run") ?? [];
			const split = runCall.indexOf("--split");

			assert.deepStrictEqual(runCall.slice(split, split + 4), ["--split", "below", "-b", "block:aaaa7460d8"]);
			assert.include(textOf(opened), `Opened pane (below) "A2" (block:new) beside "logs" in /repo`);

			assert.deepStrictEqual(opened.details, {
				block: "block:new",
				label: "A2",
				placement: "below",
				anchor: "block:aaaa7460d8",
			});
		}));

	it.effect("fails with the panes of the session when the anchor names none", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const error = failure(yield* Effect.exit(run({ ...open, placement: "right", anchor: "nope" })));

			assert.instanceOf(error, NoSuchPane);
			assert.include(error.message, "rex open: no pane \"nope\"");
			assert.isFalse((yield* Ref.get(calls)).some((entry) => entry[0] === "run"));
		}));

	it.effect("reports a terminal that rex run opened without printing its block id", () =>
		Effect.gen(function* () {
			const terminals = yield* Terminals.make(
				RexCommandLine.of({ run: () => Effect.succeed("not json") }),
				environment,
			);

			assert.instanceOf(failure(yield* Effect.exit(terminals.run(open))), OpenUncertain);
		}));
});

const timing = { pollMilliseconds: 1, stallMilliseconds: 40 };

/** Answers for the calls a wait polls; each queue repeats its last answer once drained. */
type Script = {
	readonly status?: string[];
	/** `MISSING` answers as a terminal that no longer exists. */
	readonly process?: string[];
	readonly screen?: string[];
	readonly ports?: string[];
	/** Answers for `program_resume_records`. */
	readonly resume?: string[];
	/** The `session.view` output, naming the tabs. */
	readonly view?: string;
	/** The session files a `reply` reads; the real ones when absent. */
	readonly files?: SessionFiles["Service"];
};

const MISSING = "missing";

function next(queue: string[] | undefined, fallback: string): string {
	return (queue !== undefined && queue.length > 1 ? queue.shift() : queue?.[0]) ?? fallback;
}

function statusJson(state: string, at: number, message?: string) {
	return JSON.stringify({ records: [{ state, updated_at: new Date(at).toISOString(), app: "pi", msg: message }] });
}

function scriptedCommandLine(calls: Calls, script: Script) {
	let opened = 0;

	return RexCommandLine.of({
		run: (commandArguments) =>
			Effect.gen(function* () {
				yield* Ref.update(calls, (all) => [...all, commandArguments]);

				const [command = "", sub = ""] = commandArguments;

				if (command === "run")
					return `{"window_id":"window:w","block_ids":["block:${opened++ === 0 ? "new" : `new${opened}`}"]}`;

				if (command === "capture")
					return next(script.screen, "line\n");

				if (command === "block" && sub === "call") {
					if (commandArguments[4] === "program_status")
						return next(script.status, `{"records":[]}`);

					if (commandArguments[4] === "ports")
						return next(script.ports, `{"status":"ok","ports":[]}`);

					if (commandArguments[4] === "program_resume_records")
						return next(script.resume, `{"records":[]}`);

					const answer = next(script.process, `{"last_exit":null}`);

					if (answer === MISSING)
						return yield* new RexFailed({ commandArguments, code: 3, standardError: "not found", killed: false });

					return answer;
				}

				if (command === "api" && commandArguments[4] === "session.view")
					return script.view ?? "";

				if (command === "block" && sub === "ls") {
					return JSON.stringify({
						blocks: [
							{
								block_id: "block:pi",
								label: "shell",
								creator_name: "com.superlogical.terminal",
								window_id: "window:pi",
							},
							{
								block_id: "block:new",
								label: "pi",
								creator_name: "com.superlogical.terminal",
								window_id: "window:w",
							},
						],
					});
				}

				return "";
			}),
	});
}

function setupScripted(script: Script = {}) {
	return Effect.gen(function* () {
		const calls = yield* Ref.make<readonly (readonly string[])[]>([]);
		const terminals = yield* Terminals.make(scriptedCommandLine(calls, script), environment, timing, script.files);

		yield* terminals.run({
			kind: "Open",
			program: { kind: "Command", command: "pi" },
			cwd: "/r",
			label: "agent",
			placement: "right",
			focus: false,
		});

		return { calls, run: terminals.run };
	});
}

function prompt(settle: Settle = { states: SETTLED_STATES, timeoutMilliseconds: 2000 }): TerminalRequest {
	return {
		kind: "Send",
		target: "agent",
		inputs: [{ kind: "Text", text: "do it" }, { kind: "Keys", keys: ["enter"] }],
		settle,
	};
}

describe("send with wait", () => {
	it.live("returns once the agent went working and then settled, with its screen", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setupScripted({
				status: [
					statusJson("idle", 1000),
					statusJson("idle", 1000),
					statusJson("working", 2000),
					statusJson("done", 3000, "fixed"),
				],
				screen: ["answer\n"],
			});

			const result = yield* run(prompt());

			assert.include(textOf(result), `"agent" settled: pi done: fixed`);
			assert.include(textOf(result), "answer");

			const sent = (yield* Ref.get(calls)).filter((entry) => entry[0] === "send" || entry[0] === "send-key");

			assert.deepStrictEqual(sent, [
				["send", "-b", "block:new", "--", "do it"],
				["send-key", "-b", "block:new", "--", "enter"],
			]);
		}));

	it.live("reports a stall, not success, when the status never moves past the one before the input", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ status: [statusJson("done", 1000)] });

			assert.instanceOf(failure(yield* Effect.exit(run(prompt()))), PromptStalled);
		}));

	it.live("times out while the agent keeps working", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ status: [statusJson("idle", 1000), statusJson("working", 2000)] });
			const error = failure(yield* Effect.exit(run(prompt({ states: SETTLED_STATES, timeoutMilliseconds: 60 }))));

			assert.instanceOf(error, WaitTimedOut);
			assert.include(error.message, "last: pi working");
		}));
});

const waitOnExit: TerminalRequest = {
	kind: "Wait",
	target: "agent",
	condition: { kind: "Exit" },
	timeoutMilliseconds: 1000,
};

describe("wait", () => {
	it.live("returns the exit status of the program", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({
				process: [`{"last_exit":null}`, `{"last_exit":{"exit_code":2,"error":"exit status 2"}}`],
			});

			const result = yield* run(waitOnExit);

			assert.include(textOf(result), `"agent" exited 2 (exit status 2).`);
		}));

	it.live("treats a terminal that closed as ended, and forgets it", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ process: [MISSING] });
			const result = yield* run(waitOnExit);

			assert.include(textOf(result), "closed");
		}));

	it.live("finds output already on screen or arriving later, and names the line", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ screen: ["booting\n", "booting\nready on :3000\n"] });

			const result = yield* run({
				kind: "Wait",
				target: "agent",
				condition: { kind: "Output", pattern: /ready/ },
				timeoutMilliseconds: 1000,
			});

			assert.include(textOf(result), "ready on :3000");
		}));

	it.live("returns when the agent reaches a wanted state, and times out otherwise", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ status: [statusJson("working", 1), statusJson("blocked", 2)] });

			const reached = yield* run({
				kind: "Wait",
				target: "agent",
				condition: { kind: "State", states: ["blocked"] },
				timeoutMilliseconds: 1000,
			});

			assert.include(textOf(reached), "is pi blocked");

			const timedOut = yield* Effect.exit(
				run({ kind: "Wait", target: "agent", condition: { kind: "State", states: ["done"] }, timeoutMilliseconds: 20 }),
			);

			assert.instanceOf(failure(timedOut), WaitTimedOut);
		}));
});

describe("wait for a state or the program's end, as a watch does", () => {
	const watchWait = (states: readonly ["working"] | readonly ["done"]): TerminalRequest => ({
		kind: "Wait",
		target: "agent",
		condition: { kind: "StateOrExit", states },
		timeoutMilliseconds: 1000,
	});

	it.live("returns when the agent reaches the state", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ status: [statusJson("idle", 1), statusJson("done", 2)] });
			const result = yield* run(watchWait(["done"]));

			assert.include(textOf(result), "is pi done");
			assert.strictEqual(result.details.end, "Reached");
		}));

	it.live("returns when the program exits first, with its exit code in the details", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({
				process: [`{"last_exit":null}`, `{"last_exit":{"exit_code":1,"error":"exit status 1"}}`],
			});

			const result = yield* run(watchWait(["working"]));

			assert.include(textOf(result), `"agent" exited 1 (exit status 1).`);
			assert.deepInclude(result.details, { end: "Exited", exit: 1 });
		}));

	it.live("treats a pane that closed as ended", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ process: [MISSING] });

			assert.strictEqual((yield* run(watchWait(["done"]))).details.end, "Closed");
		}));
});

function portsJson(status: string, ports: readonly number[]) {
	return JSON.stringify({ status, ports: ports.map((port) => ({ port, address: "::", protocol: "tcp", pid: 7 })) });
}

describe("wait for a port", () => {
	it.live("returns once the pane listens on the port, naming every listener", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({
				ports: [portsJson("ok", []), portsJson("ok", [9229]), portsJson("ok", [9229, 4321])],
			});

			const result = yield* run({
				kind: "Wait",
				target: "agent",
				condition: { kind: "Port", port: 4321 },
				timeoutMilliseconds: 1000,
			});

			assert.include(textOf(result), `"agent" is listening on 9229 on ::, 4321 on ::.`);
		}));

	it.live("with any, returns on the first listener", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ ports: [portsJson("ok", []), portsJson("ok", [5173])] });

			const result = yield* run({
				kind: "Wait",
				target: "agent",
				condition: { kind: "Port", port: "any" },
				timeoutMilliseconds: 1000,
			});

			assert.include(textOf(result), "listening on 5173 on ::");
		}));

	it.live("ends early when the program exits before listening", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ process: [`{"last_exit":{"exit_code":1,"error":"exit status 1"}}`] });

			const result = yield* run({
				kind: "Wait",
				target: "agent",
				condition: { kind: "Port", port: 4321 },
				timeoutMilliseconds: 1000,
			});

			assert.include(textOf(result), `"agent" exited 1 (exit status 1) before listening on TCP port 4321`);
		}));

	it.live("with any, names the condition plainly when the program exits first", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ process: [`{"last_exit":{"exit_code":1,"error":"exit status 1"}}`] });

			const result = yield* run({
				kind: "Wait",
				target: "agent",
				condition: { kind: "Port", port: "any" },
				timeoutMilliseconds: 1000,
			});

			assert.include(textOf(result), "before listening on any TCP port;");
		}));

	it.live("on timeout with a partial port list, says the port may be open", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ ports: [portsJson("partial", [9229])] });

			const error = failure(yield* Effect.exit(
				run({ kind: "Wait", target: "agent", condition: { kind: "Port", port: 4321 }, timeoutMilliseconds: 20 }),
			));

			assert.instanceOf(error, WaitTimedOut);

			assert.include(
				error.message,
				"listening on 9229 on ::; Rex could not look at every process, so the port may be open",
			);
		}));

	it.live("treats a pane that closed as ended", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ process: [MISSING] });

			const result = yield* run({
				kind: "Wait",
				target: "agent",
				condition: { kind: "Port", port: 4321 },
				timeoutMilliseconds: 1000,
			});

			assert.include(textOf(result), "closed");
		}));
});

describe("move", () => {
	it.effect("moves a pane to the right of another, or below it, by block ids", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const right = yield* run({ kind: "Move", target: "logs2", anchor: "logs", placement: "right" });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1), [
				"move",
				"-s",
				"session:s",
				"block:bbbb7460d8",
				"right",
				"block:aaaa7460d8",
			]);

			assert.strictEqual(textOf(right), `Moved "logs2" to the right of "logs".`);

			assert.deepStrictEqual(right.details, {
				block: "block:bbbb7460d8",
				label: "logs2",
				anchor: "block:aaaa7460d8",
				placement: "right",
			});

			const below = yield* run({ kind: "Move", target: "logs2", anchor: "logs", placement: "below" });

			assert.strictEqual(textOf(below), `Moved "logs2" below "logs".`);
		}));

	it.effect("moves a pane next to Pi's own pane, but never moves Pi's own pane", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();

			yield* run({ kind: "Move", target: "logs", anchor: "shell", placement: "below" });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1)?.slice(3), ["block:aaaa7460d8", "below", "block:pi"]);

			const ownMove: TerminalRequest = { kind: "Move", target: "shell", anchor: "logs", placement: "right" };
			const own = failure(yield* Effect.exit(run(ownMove)));

			assert.instanceOf(own, OwnPane);
		}));

	it.effect("refuses to move a pane next to itself, and outside a Rex terminal", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const sameMove: TerminalRequest = { kind: "Move", target: "logs", anchor: "logs", placement: "right" };
			const same = failure(yield* Effect.exit(run(sameMove)));

			assert.instanceOf(same, InvalidRequest);
			assert.isFalse((yield* Ref.get(calls)).some((entry) => entry[0] === "move"));

			const outside = yield* setup({ environment: environmentFrom({ SHELL: "/bin/zsh" }) });

			const request: TerminalRequest = { kind: "Move", target: "block:a", anchor: "block:b", placement: "right" };

			assert.instanceOf(failure(yield* Effect.exit(outside.run(request))), NotInRex);
		}));
});

describe("close with tab", () => {
	it.effect("closes the tab of a pane that is alone in it, and forgets the pane", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();

			yield* run(open);

			const closed = yield* run({ kind: "Close", target: "dev", tab: true });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1), ["window", "close", "-s", "session:s", "window:w"]);
			assert.strictEqual(textOf(closed), `Closed the tab of "dev".`);
			assert.deepStrictEqual(closed.details, { block: "block:new", label: "dev", tab: true });
			assert.instanceOf(failure(yield* Effect.exit(run({ kind: "Close", target: "dev" }))), NoSuchPane);
		}));

	it.effect("refuses a tab that holds other panes, naming them, unless forced", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const refused = failure(yield* Effect.exit(run({ kind: "Close", target: "logs", tab: true })));

			assert.instanceOf(refused, TabInUse);
			assert.include(refused.message, "also holds 1 other pane (logs2)");
			assert.isFalse((yield* Ref.get(calls)).some((entry) => entry[0] === "window"));

			const forced = yield* run({ kind: "Close", target: "logs", tab: true, force: true });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1), ["window", "close", "-s", "session:s", "window:logs"]);
			assert.strictEqual(textOf(forced), `Closed the tab of "logs" with 1 other pane.`);
		}));

	it.effect("never closes the tab of Pi's own pane, forced or not", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();

			for (const force of [undefined, true] as const) {
				const request: TerminalRequest = force === undefined
					? { kind: "Close", target: "shell", tab: true }
					: { kind: "Close", target: "shell", tab: true, force };

				const error = failure(yield* Effect.exit(run(request)));

				assert.instanceOf(error, TabInUse);
				assert.include(error.message, "holds this Pi's own pane");
			}

			assert.isFalse((yield* Ref.get(calls)).some((entry) => entry[0] === "window"));
		}));

	it.effect("reports a tab closed elsewhere as already closed", () =>
		Effect.gen(function* () {
			const { run } = yield* setup({ tabRenameFails: true });
			const closed = yield* run({ kind: "Close", target: "logs", tab: true, force: true });

			assert.strictEqual(textOf(closed), `The tab of "logs" was already closed.`);
		}));

	it.effect("cannot close a tab outside a Rex terminal", () =>
		Effect.gen(function* () {
			const { run } = yield* setup({ environment: environmentFrom({ SHELL: "/bin/zsh" }) });

			assert.instanceOf(
				failure(yield* Effect.exit(run({ kind: "Close", target: "block:a", tab: true }))),
				NotInRex,
			);
		}));
});

describe("open with prompt", () => {
	const agent: TerminalRequest = {
		kind: "Open",
		program: { kind: "Command", command: "pi" },
		cwd: "/r",
		label: "A1",
		placement: "right",
		focus: false,
		prompt: "Go",
		startTimeoutMilliseconds: 200,
	};

	const setupAgent = (script: Script) =>
		Effect.gen(function* () {
			const calls = yield* Ref.make<readonly (readonly string[])[]>([]);
			const terminals = yield* Terminals.make(scriptedCommandLine(calls, script), environment, timing);

			return { calls, run: terminals.run };
		});

	const sentCalls = (calls: readonly (readonly string[])[]) =>
		calls.filter((entry) => entry[0] === "send" || entry[0] === "send-key");

	it.live("waits for the idle agent, types the prompt with enter and waits for the turn to start", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setupAgent({
				status: [statusJson("idle", 1000), statusJson("working", 2000)],
			});

			const opened = yield* run(agent);

			assert.deepStrictEqual(sentCalls(yield* Ref.get(calls)), [
				["send", "-b", "block:new", "--", "Go"],
				["send-key", "-b", "block:new", "--", "enter"],
			]);

			assert.include(textOf(opened), "Its agent took the prompt and started a turn.");

			assert.deepStrictEqual(opened.details, {
				block: "block:new",
				label: "A1",
				placement: "right",
				prompted: true,
			});
		}));

	it.live("counts a turn too short to see as started, because the agent reported again", () =>
		Effect.gen(function* () {
			const { run } = yield* setupAgent({ status: [statusJson("idle", 1000), statusJson("done", 1500)] });

			assert.include(textOf(yield* run(agent)), "started a turn");
		}));

	it.live("fails when the agent never gets idle, sends nothing and leaves the pane open and tracked", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setupAgent({});
			const error = failure(yield* Effect.exit(run(agent)));

			assert.instanceOf(error, AgentNotReady);
			assert.include(error.message, "did not report idle within 0.2 s (last: no status reported)");
			assert.deepStrictEqual(sentCalls(yield* Ref.get(calls)), []);

			const closed = yield* run({ kind: "Close", target: "A1" });

			assert.deepStrictEqual(closed.content, [{ type: "text", text: `Closed "A1".` }]);
		}));

	it.live("fails when the agent reports no turn after the prompt", () =>
		Effect.gen(function* () {
			const { run } = yield* setupAgent({ status: [statusJson("idle", 1000)] });
			const error = failure(yield* Effect.exit(run(agent)));

			assert.instanceOf(error, PromptNotStarted);
			assert.include(error.message, "reported no turn within 0.04 s (last: pi idle)");
		}));

	it.live("sends the prompt after the tab is named and the split is made", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setupAgent({ status: [statusJson("idle", 1000), statusJson("working", 2000)] });

			yield* run({ ...agent, placement: "tab", tab: "Wave 1" });

			const order = (yield* Ref.get(calls)).map((entry) => entry[0]);

			assert.isBelow(order.indexOf("run"), order.indexOf("window"));
			assert.isBelow(order.indexOf("window"), order.indexOf("send"));
		}));
});

describe("rename", () => {
	it.effect("renames the tab that holds a pane, whichever tab it is in", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const renamed = yield* run({ kind: "Rename", target: "logs", tab: "Wave 1" });

			assert.deepStrictEqual((yield* Ref.get(calls)).slice(-2), [
				["api", "call", "-s", "session:s", "session.view"],
				["window", "rename", "-s", "session:s", "window:logs", "Wave 1"],
			]);

			assert.strictEqual(textOf(renamed), `Renamed the tab of "logs" to "Wave 1".`);
			assert.deepStrictEqual(renamed.details, { block: "block:aaaa7460d8", label: "logs", tab: "Wave 1" });
		}));

	it.effect("renames Pi's own tab, which does not touch its pane", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();

			yield* run({ kind: "Rename", target: "block:pi", tab: "Supervisor" });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1), [
				"window",
				"rename",
				"-s",
				"session:s",
				"window:pi",
				"Supervisor",
			]);
		}));

	it.effect("renames the pane and its tab in one call", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const renamed = yield* run({ kind: "Rename", target: "logs", label: "A1 done", tab: "Wave 1" });
			const renames = (yield* Ref.get(calls)).filter((entry) => entry[1] === "rename");

			assert.strictEqual(textOf(renamed), `Renamed "logs" to "A1 done" and its tab to "Wave 1".`);
			assert.deepStrictEqual(renames.map((entry) => entry[0]), ["block", "window"]);
		}));

	it.effect("still refuses to rename Pi's own pane when a label is given", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setup();
			const request: TerminalRequest = { kind: "Rename", target: "block:pi", label: "x", tab: "T" };

			assert.instanceOf(failure(yield* Effect.exit(run(request))), OwnPane);
			assert.isFalse((yield* Ref.get(calls)).some((entry) => entry[1] === "rename"));
		}));

	it.effect("fails when the pane is in no window of the session", () =>
		Effect.gen(function* () {
			const { run } = yield* setup();
			const request: TerminalRequest = { kind: "Rename", target: `block:${"0".repeat(45)}`, tab: "T" };
			const error = failure(yield* Effect.exit(run(request)));

			assert.instanceOf(error, UnexpectedOutput);
			assert.include(error.message, "is in no window of the session");
		}));

	it.effect("cannot rename a tab outside a Rex terminal", () =>
		Effect.gen(function* () {
			const { run } = yield* setup({ environment: environmentFrom({ SHELL: "/bin/zsh" }) });
			const request: TerminalRequest = { kind: "Rename", target: "block:abc", tab: "T" };

			assert.instanceOf(failure(yield* Effect.exit(run(request))), NotInRex);
		}));
});

describe("rename, focus, status, list", () => {
	it.effect("renames an opened terminal, which then answers to the new label only", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setupScripted();

			yield* run({ kind: "Rename", target: "agent", label: "reviewer" });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1), ["block", "rename", "block:new", "reviewer"]);

			yield* run({ kind: "Close", target: "reviewer" });
		}));

	it.effect("will not rename Pi's own pane, or onto a taken label", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted();

			assert.instanceOf(failure(yield* Effect.exit(run({ kind: "Rename", target: "block:pi", label: "x" }))), OwnPane);

			yield* run({ ...open, cwd: "/r", label: "other" });

			assert.instanceOf(
				failure(yield* Effect.exit(run({ kind: "Rename", target: "agent", label: "other" }))),
				LabelTaken,
			);
		}));

	it.effect("focuses a session pane by label", () =>
		Effect.gen(function* () {
			const { calls, run } = yield* setupScripted();

			yield* run({ kind: "Focus", target: "shell" });

			assert.deepStrictEqual((yield* Ref.get(calls)).at(-1), ["focus", "block:pi"]);
		}));

	it.effect("reports status and the program", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({
				status: [statusJson("working", 1, "Thinking")],
				process: [`{"last_exit":null,"foreground":{"name":"node","argv0":"pi"}}`],
			});

			const result = yield* run({ kind: "Status", target: "agent" });

			assert.strictEqual(textOf(result), `"agent" (block:new): pi working: Thinking; running pi.`);
		}));

	it.effect("lists the tab of each pane, leaving out tabs nobody named and tabs named like the pane", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({
				status: [statusJson("idle", 1)],
				view: JSON.stringify({
					windows: [
						{ window_id: "window:pi", label: "Window b50ed3b7", layers: [] },
						{ window_id: "window:w", label: "Wave 1 · Reviewers", layers: [] },
					],
				}),
			});

			const text = textOf(yield* run({ kind: "List" }));

			assert.include(text, "- shell block:pi (this Pi): ");
			assert.include(text, "- agent block:new [tab \"Wave 1 · Reviewers\"] (opened here): pi idle");
		}));

	it.effect("lists the panes without tab names when the session view cannot be had", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ status: [statusJson("idle", 1)], view: "not json" });

			assert.include(textOf(yield* run({ kind: "List" })), "- agent block:new (opened here): pi idle");
		}));

	it.effect("lists the session's panes, marking this Pi and the ones it opened", () =>
		Effect.gen(function* () {
			const { run } = yield* setupScripted({ status: [statusJson("idle", 1)] });
			const text = textOf(yield* run({ kind: "List" }));

			assert.include(text, "block:pi (this Pi)");
			assert.include(text, "- agent block:new (opened here): pi idle");
		}));
});

function sessionLine(role: string, text: string, timestamp = "2026-12-09T22:05:00.000Z") {
	return JSON.stringify({
		type: "message",
		timestamp,
		message: { role, content: [{ type: "text", text }], stopReason: "stop" },
	});
}

type ResumeRecord = Readonly<Record<string, string | boolean | readonly string[]>>;

const resumeJson = (...records: readonly ResumeRecord[]) => JSON.stringify({ records });

function piRecord(session: string, extra: ResumeRecord = {}): ResumeRecord {
	return {
		program: "pi",
		cwd: "/work/pi",
		chosen: true,
		command: ["pi", "--session", session],
		...extra,
	};
}

/** Session files in memory: `find` answers one file, `tail` the tail of its text for each size asked. */
function fakeSessionFiles(text: string, options: { readonly missing?: boolean } = {}) {
	const asked: number[] = [];
	const plans: Parameters<SessionFiles["Service"]["find"]>[0][] = [];
	const file = "/agent/sessions/--work-pi--/2026-12-09T22-00-00-000Z_one.jsonl";

	const service: SessionFiles["Service"] = {
		find: (plan) => {
			plans.push(plan);

			return options.missing === true
				? Effect.fail(
						new SessionNotFound({ session: plan.identifier, searched: ["/agent/sessions/--work-pi--"], matches: [] }),
					)
				: Effect.succeed(file);
		},
		tail: (_file, bytes) => {
			asked.push(bytes);

			return Effect.succeed({ text: text.slice(-bytes), isWhole: bytes >= text.length });
		},
	};

	return { service, asked, plans, file };
}

describe("reply", () => {
	const answered = [
		sessionLine("user", "go"),
		sessionLine("assistant", "DONE https://example.test/pull/17"),
	].join("\n");

	it.effect("returns the last assistant message of the pane's Pi in full, from the session it reported", () =>
		Effect.gen(function* () {
			const files = fakeSessionFiles(answered);

			const { calls, run } = yield* setupScripted({
				status: [statusJson("done", 1, "R2")],
				resume: [resumeJson(piRecord("one"))],
				files: files.service,
			});

			const result = yield* run({ kind: "Reply", target: "agent" });

			assert.strictEqual(
				textOf(result),
				[
					`"agent" (block:new): pi done: R2. Last reply from 2026-12-09T22:05:00.000Z (session one):`,
					"",
					"DONE https://example.test/pull/17",
				].join("\n"),
			);

			assert.deepStrictEqual(result.details, {
				block: "block:new",
				label: "agent",
				state: "done",
				session: "one",
				file: files.file,
				timestamp: "2026-12-09T22:05:00.000Z",
				stopReason: "stop",
			});

			assert.deepStrictEqual(files.plans, [{
				identifier: "one",
				file: undefined,
				directories: ["/agent/sessions/--work-pi--"],
				root: "/agent/sessions",
			}]);

			assert.deepStrictEqual((yield* Ref.get(calls)).slice(-2), [
				["block", "call", "-b", "block:new", "program_status"],
				["block", "call", "-b", "block:new", "program_resume_records"],
			]);
		}));

	it.effect("refuses Pi's own pane, by label or id", () =>
		Effect.gen(function* () {
			const files = fakeSessionFiles(answered);
			const { run } = yield* setupScripted({ resume: [resumeJson(piRecord("one"))], files: files.service });

			assert.instanceOf(failure(yield* Effect.exit(run({ kind: "Reply", target: "shell" }))), OwnPane);
			assert.instanceOf(failure(yield* Effect.exit(run({ kind: "Reply", target: "block:pi" }))), OwnPane);
			assert.deepStrictEqual(files.plans, []);
		}));

	it.effect("says so when the pane has reported no session, or only another program's", () =>
		Effect.gen(function* () {
			const none = yield* setupScripted({ resume: [resumeJson()], files: fakeSessionFiles(answered).service });

			assert.deepStrictEqual(
				failure(yield* Effect.exit(none.run({ kind: "Reply", target: "agent" }))),
				new NoSessionReported({ label: "agent", block: "block:new", programs: [] }),
			);

			const other = yield* setupScripted({
				resume: [resumeJson({ program: "claude", command: ["claude"] })],
				files: fakeSessionFiles(answered).service,
			});

			assert.deepStrictEqual(
				failure(yield* Effect.exit(other.run({ kind: "Reply", target: "agent" }))),
				new NoSessionReported({ label: "agent", block: "block:new", programs: ["claude"] }),
			);
		}));

	it.effect("takes the session Rex would resume when several Pi sessions are reported, and fails when none is", () =>
		Effect.gen(function* () {
			const two = [piRecord("old", { chosen: false }), piRecord("one")];
			const files = fakeSessionFiles(answered);
			const chosen = yield* setupScripted({ resume: [resumeJson(...two)], files: files.service });

			yield* chosen.run({ kind: "Reply", target: "agent" });

			assert.strictEqual(files.plans[0]?.identifier, "one");

			const unmarked = yield* setupScripted({
				resume: [resumeJson(piRecord("a", { chosen: false }), piRecord("b", { chosen: false }))],
				files: fakeSessionFiles(answered).service,
			});

			const error = failure(yield* Effect.exit(unmarked.run({ kind: "Reply", target: "agent" })));

			assert.instanceOf(error, SeveralSessions);
			assert.deepStrictEqual(error instanceof SeveralSessions && error.sessions, ["pi --session a", "pi --session b"]);
		}));

	it.effect("passes the agent directory, session directory and path a resume command names to the search", () =>
		Effect.gen(function* () {
			const files = fakeSessionFiles(answered);

			const { run } = yield* setupScripted({
				resume: [resumeJson(piRecord("/s/2026-12-09T22-00-00-000Z_one.jsonl", {
					command: ["pi", "--agent-dir", "/other", "--session", "/s/2026-12-09T22-00-00-000Z_one.jsonl"],
				}))],
				files: files.service,
			});

			yield* run({ kind: "Reply", target: "agent" });

			assert.deepStrictEqual(files.plans[0], {
				identifier: "one",
				file: "/s/2026-12-09T22-00-00-000Z_one.jsonl",
				directories: [],
				root: undefined,
			});
		}));

	it.effect("fails when the resume command names no session, when its file is missing, and when it has no reply", () =>
		Effect.gen(function* () {
			const bare = yield* setupScripted({
				resume: [resumeJson(piRecord("one", { command: ["pi"] }))],
				files: fakeSessionFiles(answered).service,
			});

			assert.instanceOf(failure(yield* Effect.exit(bare.run({ kind: "Reply", target: "agent" }))), UnexpectedOutput);

			const gone = yield* setupScripted({
				resume: [resumeJson(piRecord("one"))],
				files: fakeSessionFiles(answered, { missing: true }).service,
			});

			assert.instanceOf(failure(yield* Effect.exit(gone.run({ kind: "Reply", target: "agent" }))), SessionNotFound);

			const silent = yield* setupScripted({
				resume: [resumeJson(piRecord("one"))],
				files: fakeSessionFiles(sessionLine("user", "go")).service,
			});

			assert.instanceOf(failure(yield* Effect.exit(silent.run({ kind: "Reply", target: "agent" }))), NoReplyYet);
		}));

	it.effect("reads more of a long session file until it finds a reply", () =>
		Effect.gen(function* () {
			const filler = sessionLine("toolResult", "x".repeat(100_000));
			const text = [sessionLine("assistant", "early reply"), filler, sessionLine("assistant", "")].join("\n");
			const files = fakeSessionFiles(text);
			const { run } = yield* setupScripted({ resume: [resumeJson(piRecord("one"))], files: files.service });
			const result = yield* run({ kind: "Reply", target: "agent" });

			assert.include(textOf(result), "early reply");
			assert.deepStrictEqual(files.asked, [65_536, 524_288]);
		}));

	it.effect("warns when the agent is still working, or has a prompt it has not answered", () =>
		Effect.gen(function* () {
			const text = [sessionLine("assistant", "first part"), sessionLine("user", "more")].join("\n");
			const files = fakeSessionFiles(text);

			const { run } = yield* setupScripted({
				status: [statusJson("working", 1)],
				resume: [resumeJson(piRecord("one"))],
				files: files.service,
			});

			const body = textOf(yield* run({ kind: "Reply", target: "agent" }));

			assert.include(body, "[The agent is still working; this may not be its final message.]");
			assert.include(body, "[The latest prompt has no reply yet; this is the one before it.]");
			assert.isTrue(body.endsWith("first part"));
		}));

	it.effect("cuts a reply to the output limit, keeping its end and naming the session file", () =>
		Effect.gen(function* () {
			const long = `${"x".repeat(200_000)}\nBLOCKED: need the token`;
			const files = fakeSessionFiles(sessionLine("assistant", long), {});

			const { run } = yield* setupScripted({ resume: [resumeJson(piRecord("one"))], files: files.service });
			const body = textOf(yield* run({ kind: "Reply", target: "agent" }));

			assert.include(body, "of the reply;");
			assert.include(body, `the session file ${files.file} has all of it]`);
			assert.isTrue(body.endsWith("BLOCKED: need the token"));
			assert.isBelow(Buffer.byteLength(body), 60 * 1024);
		}));

	it.effect("reports a last message that failed with no text", () =>
		Effect.gen(function* () {
			const failed = JSON.stringify({
				type: "message",
				timestamp: "2026-12-09T22:06:00.000Z",
				message: { role: "assistant", content: [], stopReason: "error", errorMessage: "429 rate limit" },
			});

			const files = fakeSessionFiles([sessionLine("user", "go"), failed].join("\n"));
			const { run } = yield* setupScripted({ resume: [resumeJson(piRecord("one"))], files: files.service });
			const result = yield* run({ kind: "Reply", target: "agent" });

			assert.include(textOf(result), "The agent's last message ended with error: 429 rate limit, and has no text.");
			assert.strictEqual(result.details.stopReason, "error");
		}));
});
