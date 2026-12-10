import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Reply } from "~/services/terminals";
import type { TerminalRequest, WatchRequest } from "~/utilities/types";

import { assert, describe, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { TestClock } from "effect/testing";
import { vi } from "vite-plus/test";

import { fake } from "../support/fake";
import { NoReplyYet, NoSuchPane, RexFailed } from "~/configuration/errors";
import { Terminals } from "~/services/terminals";
import { Watcher } from "~/services/watcher";
import { PiApi } from "~/utilities/define-program";

const textReply = (text: string): Reply => ({ content: [{ type: "text", text }], details: {} });

const textOf = (reply: Reply) => reply.content.map((block) => ("text" in block ? block.text : "")).join("");

type Message = { content: string; details: Record<string, string> };

/** A watch forked in the layer's scope runs as soon as the test yields. */
const settle = Effect.forEach(Array.from({ length: 20 }), () => Effect.yieldNow, { discard: true });

function watchOf(target: string, lines = 18): WatchRequest {
	return {
		kind: "Watch",
		targets: [target],
		lines,
		timeoutMilliseconds: 3_000_000,
	};
}

const timedOut = new RexFailed({ commandArguments: ["wait"], code: -1, standardError: "", killed: true });

const noReply = new NoReplyYet({ label: "agent", file: "/sessions/one.jsonl" });

function lastReplyOf(body: string | undefined) {
	return (target: string) =>
		body === undefined
			? Effect.fail(noReply)
			: Effect.succeed({
					label: target,
					block: "block:new",
					status: undefined,
					session: "one",
					file: "/sessions/one.jsonl",
					timestamp: undefined,
					stopReason: undefined,
					body,
				});
}

/** A pane whose agent has finished and left no reply to read: waits time out at once, the status says done. */
const settledTerminals = Terminals.of({
	lastReply: lastReplyOf(undefined),
	run: (request: TerminalRequest) => {
		switch (request.kind) {
			case "Status":
				return Effect.succeed(textReply(`"agent" (block:new): pi done; running pi.`));

			case "Read":
				return Effect.succeed(textReply("─────\nfinal answer\n\n"));

			default:
				return Effect.fail(timedOut);
		}
	},
});

/** A pane whose agent has finished and left the reply "DONE: the work is merged". */
const repliedTerminals = Terminals.of({
	...settledTerminals,
	lastReply: lastReplyOf("DONE: the work is merged"),
});

/** A pane that never settles: every call waits for ever. */
const hangingTerminals = Terminals.of({ run: () => Effect.never, lastReply: () => Effect.never });

const unreachableTerminals = Terminals.of({
	lastReply: lastReplyOf(undefined),
	run: (request: TerminalRequest) =>
		request.kind === "Status"
			? Effect.fail(new NoSuchPane({ action: "status", target: "ghost", panes: [] }))
			: Effect.fail(timedOut),
});

function fakeContext() {
	const statuses: (string | undefined)[] = [];
	const keys: string[] = [];

	const context = fake<ExtensionContext>({
		hasUI: true,
		ui: {
			setStatus: (key: string, text: string | undefined) => {
				keys.push(key);
				statuses.push(text);
			},
		},
	});

	return { statuses, keys, context };
}

/** The watcher on `terminals`, living as long as the test's scope. */
function setup(terminals: Terminals["Service"]) {
	return Effect.gen(function* () {
		const sendMessage = vi.fn();

		const layer = Watcher.layer.pipe(
			Layer.provide(Layer.succeed(Terminals, terminals)),
			Layer.provide(Layer.succeed(PiApi, fake<ExtensionAPI>({ sendMessage }))),
		);

		const watcher = Context.get(yield* Layer.build(layer), Watcher);
		const messages = () => sendMessage.mock.calls as [Message, object][];

		return { watcher, messages };
	});
}

describe("Watcher with several panes", () => {
	it.effect("gives each pane its own watch, footer entry and report", () =>
		Effect.gen(function* () {
			const { watcher, messages } = yield* setup(settledTerminals);
			const { context, statuses } = fakeContext();
			const result = yield* watcher.start({ ...watchOf("a"), targets: ["a", "b"] }, context);

			assert.strictEqual(textOf(result), "Watching a, b.");
			assert.deepStrictEqual(result.details, { blocks: "a, b", started: 2 });
			assert.strictEqual(statuses.at(-1), "●(2/2)");

			yield* settle;

			assert.strictEqual(messages().length, 2);

			assert.deepStrictEqual(
				messages().map(([message]) => message.details.block).sort(),
				["a", "b"],
			);

			assert.deepStrictEqual(yield* watcher.list, []);
		}));

	it.effect("watches the panes that are not watched yet and names the others", () =>
		Effect.gen(function* () {
			const { watcher } = yield* setup(hangingTerminals);
			const { context } = fakeContext();

			yield* watcher.start(watchOf("a"), context);

			const result = yield* watcher.start({ ...watchOf("a"), targets: ["a", "b", "b"] }, context);

			assert.strictEqual(textOf(result), "Watching b. Already watching a.");
			assert.deepStrictEqual((yield* watcher.list).map((watch) => watch.block), ["a", "b"]);
		}));
});

describe("Watcher", () => {
	it.effect("returns at once and later reports the settled pane as a follow-up message that starts a turn", () =>
		Effect.gen(function* () {
			const { watcher, messages } = yield* setup(settledTerminals);
			const { context } = fakeContext();
			const result = yield* watcher.start(watchOf("agent", 5), context);

			assert.strictEqual(textOf(result), "Watching agent.");
			assert.deepStrictEqual(result.details, { block: "agent", started: true });

			yield* settle;

			assert.strictEqual(messages().length, 1);
			assert.deepStrictEqual(messages()[0]?.[1], { deliverAs: "followUp", triggerTurn: true });
			assert.match(
				messages()[0]?.[0].content ?? "",
				new RegExp([
					String.raw`^Rex pane "agent" is done after \d+s:\n\n`,
					String.raw`\[Showing the screen, not the reply: rex reply: .* holds no reply from its agent yet\.\]\n`,
					"final answer$",
				].join("")),
			);

			assert.deepStrictEqual(messages()[0]?.[0].details, { block: "agent", status: "done" });
			assert.deepStrictEqual(yield* watcher.list, []);
		}));

	it.effect("reports the reply of the agent, not its screen, when there is one", () =>
		Effect.gen(function* () {
			const { watcher, messages } = yield* setup(repliedTerminals);
			const { context } = fakeContext();

			yield* watcher.start(watchOf("agent", 5), context);
			yield* settle;

			assert.match(
				messages()[0]?.[0].content ?? "",
				/^Rex pane "agent" is done after \d+s:\n\nDONE: the work is merged$/,
			);
		}));

	it.effect("counts the running and started watches under the rex key, then clears it and starts over", () =>
		Effect.gen(function* () {
			const { watcher } = yield* setup(hangingTerminals);
			const { context, keys, statuses } = fakeContext();

			yield* watcher.start(watchOf("agent"), context);
			yield* watcher.start(watchOf("other"), context);

			assert.strictEqual(statuses.at(-1), "●(2/2)");

			yield* watcher.cancel("agent");
			yield* settle;

			assert.strictEqual(statuses.at(-1), "●(1/2)");

			yield* watcher.cancel("all");
			yield* settle;

			assert.strictEqual(statuses.at(-1), undefined);
			assert.deepStrictEqual([...new Set(keys)], ["rex"]);

			const published = statuses.length;

			yield* TestClock.adjust(5000);

			assert.strictEqual(statuses.length, published);

			yield* watcher.start(watchOf("third"), context);

			assert.strictEqual(statuses.at(-1), "●(1/1)");
		}));

	it.effect("does not watch a pane twice", () =>
		Effect.gen(function* () {
			const { watcher } = yield* setup(hangingTerminals);
			const { context } = fakeContext();

			yield* watcher.start(watchOf("agent"), context);

			const second = yield* watcher.start(watchOf("agent"), context);

			assert.strictEqual(textOf(second), "Already watching agent.");
			assert.deepStrictEqual(second.details, { block: "agent", started: false });
			assert.strictEqual((yield* watcher.list).length, 1);
		}));

	it.effect("reports an unreachable pane with the reason", () =>
		Effect.gen(function* () {
			const { watcher, messages } = yield* setup(unreachableTerminals);
			const { context } = fakeContext();

			yield* watcher.start(watchOf("ghost"), context);
			yield* settle;

			assert.strictEqual(messages().length, 1);
			assert.include(messages()[0]?.[0].content ?? "", "is unreachable after");
			assert.include(messages()[0]?.[0].content ?? "", "rex status: no pane \"ghost\"");
		}));

	it.effect("sends no report for a watch that was cancelled, one pane or all of them", () =>
		Effect.gen(function* () {
			const { watcher, messages } = yield* setup(hangingTerminals);
			const { context } = fakeContext();

			yield* watcher.start(watchOf("first"), context);
			yield* watcher.start(watchOf("second"), context);
			yield* watcher.cancel("first");

			assert.deepStrictEqual((yield* watcher.list).map((watch) => watch.block), ["second"]);

			yield* watcher.cancel("all");

			assert.deepStrictEqual(yield* watcher.list, []);
			assert.strictEqual(messages().length, 0);
		}));

	it.effect("stops its watches and sends no report when the session ends", () =>
		Effect.gen(function* () {
			const { context } = fakeContext();
			const sendMessage = vi.fn();

			const layer = Watcher.layer.pipe(
				Layer.provide(Layer.succeed(Terminals, hangingTerminals)),
				Layer.provide(Layer.succeed(PiApi, fake<ExtensionAPI>({ sendMessage }))),
			);

			yield* Effect.scoped(Effect.gen(function* () {
				const watcher = Context.get(yield* Layer.build(layer), Watcher);

				yield* watcher.start(watchOf("agent"), context);
				yield* settle;
			}));

			yield* TestClock.adjust(3_000_000);

			assert.strictEqual(sendMessage.mock.calls.length, 0);
		}));
});
