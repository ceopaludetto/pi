import type { Reply } from "./terminals";
import type { WatchOutcome } from "./watch-pane";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { WatchRequest } from "~/utilities/types";

import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";

import { reply, Terminals } from "./terminals";
import { watchPane } from "./watch-pane";
import { MESSAGE_TYPE, STATUS_KEY, STATUS_REFRESH_MILLISECONDS } from "~/configuration/settings";
import { PiApi } from "~/utilities/define-program";
import { describeWatches } from "~/utilities/descriptions";
import { formatDuration } from "~/utilities/duration";
import { cleanScreen } from "~/utilities/screen";

/** A pane being watched in the background. */
export type Watch = {
	readonly block: string;
	/** Epoch milliseconds, by the Effect clock. */
	readonly startedAt: number;
	/** Undefined for the moment between registering the watch and forking it. */
	readonly fiber: Fiber.Fiber<void> | undefined;
};

type Watches = ReadonlyMap<string, Watch>;

/** The text of the footer status while panes are watched. */
const statusText = (watches: readonly Watch[], now: number): string => `Watching ${describeWatches(watches, now)}`;

/**
 * What a report says of the pane: the agent's reply when there is one, else the last `lines` of the screen, with
 * the reason there is no reply when the agent had settled.
 */
function bodyOf(outcome: WatchOutcome, lines: number): string {
	if (outcome.reply !== undefined)
		return outcome.reply;

	const screen = cleanScreen(outcome.screen, lines);

	return outcome.replyUnavailable === undefined
		? screen
		: `[Showing the screen, not the reply: ${outcome.replyUnavailable}]\n${screen}`;
}

/** The reason a watch failed, as the report names it. */
function reasonOf(cause: Cause.Cause<unknown>): string {
	const error = Option.getOrUndefined(Cause.findErrorOption(cause));

	return error instanceof Error ? error.message : Cause.pretty(cause);
}

/**
 * Watches panes in the background. A watch runs on a fiber in the layer's scope, not in the turn that started it:
 * neither Esc on the main thread nor the end of the tool call stops it. `/background cancel` and the end of the
 * session do. A watch that was cancelled sends no report.
 */
export class Watcher extends Context.Service<Watcher, {
	/**
	 * Starts watching each pane of `request`, one watch each, and returns at once. When a pane's agent is done,
	 * blocked, errored or
	 * stalled, or the time is up, its last screen lines arrive as a `rex-watch` follow-up message.
	 */
	readonly start: (request: WatchRequest, context: ExtensionContext) => Effect.Effect<Reply>;
	readonly list: Effect.Effect<readonly Watch[]>;
	/** Stops the watch of `target`, or every watch when it is `all`. */
	readonly cancel: (target: string) => Effect.Effect<void>;
}>()("rex/Watcher") {
	public static readonly layer = Layer.effect(
		Watcher,
		Effect.gen(function* () {
			const pi = yield* PiApi;
			const terminals = yield* Terminals;
			const scope = yield* Effect.scope;
			const watches = yield* Ref.make<Watches>(new Map());
			const contextReference = yield* Ref.make<ExtensionContext | undefined>(undefined);
			const ticker = yield* Ref.make<Fiber.Fiber<never> | undefined>(undefined);

			const list = Effect.map(Ref.get(watches), (current) => [...current.values()]);

			/** Publishes the status for the watches that run now, or clears it. */
			const publish = Effect.gen(function* () {
				const context = yield* Ref.get(contextReference);

				if (!context?.hasUI)
					return;

				const current = yield* list;
				const now = yield* Clock.currentTimeMillis;

				context.ui.setStatus(STATUS_KEY, current.length === 0 ? undefined : statusText(current, now));
			});

			/** Keeps the elapsed times in the status fresh while any watch runs, and stops when none does. */
			const render: Effect.Effect<void> = Effect.gen(function* () {
				yield* publish;

				const current = yield* list;
				const running = yield* Ref.get(ticker);

				if (current.length === 0 && running !== undefined) {
					yield* Ref.set(ticker, undefined);
					yield* Fiber.interrupt(running);

					return;
				}

				if (current.length > 0 && running === undefined) {
					const refresh = Effect.forever(Effect.andThen(Effect.sleep(STATUS_REFRESH_MILLISECONDS), publish));
					const fiber = yield* Effect.forkIn(refresh, scope);

					yield* Ref.set(ticker, fiber);
				}
			});

			const finish = (block: string) =>
				Effect.andThen(
					Ref.update(watches, (current) => new Map([...current].filter(([name]) => name !== block))),
					render,
				);

			/** Delivers the outcome of a watch to the agent as a follow-up message that starts a turn. */
			const report = (watch: Watch, status: string, body: string) =>
				Effect.gen(function* () {
					const elapsed = formatDuration((yield* Clock.currentTimeMillis) - watch.startedAt);

					yield* Effect.sync(() =>
						pi.sendMessage(
							{
								customType: MESSAGE_TYPE,
								content: `Rex pane "${watch.block}" is ${status} after ${elapsed}:\n\n${body}`,
								display: true,
								details: { block: watch.block, status },
							},
							{ deliverAs: "followUp", triggerTurn: true },
						),
					);
				});

			/** Starts the watch of one pane; false when the pane was already watched. */
			const startOne = Effect.fn("rex.watch")(function* (block: string, request: WatchRequest) {
				const startedAt = yield* Clock.currentTimeMillis;
				const entry: Watch = { block, startedAt, fiber: undefined };

				const added = yield* Ref.modify(watches, (current): readonly [boolean, Watches] =>
					current.has(block) ? [false, current] : [true, new Map([...current, [block, entry]])]);

				if (!added)
					return false;

				const fiber = yield* watchPane(block, request).pipe(
					Effect.provideService(Terminals, terminals),
					Effect.matchCauseEffect({
						onSuccess: (outcome) => report(entry, outcome.status, bodyOf(outcome, request.lines)),
						onFailure: (cause) =>
							Cause.hasInterruptsOnly(cause) ? Effect.void : report(entry, "unreachable", reasonOf(cause)),
					}),
					Effect.ensuring(Effect.suspend(() => finish(block))),
					Effect.forkIn(scope),
				);

				const registered = yield* Ref.modify(watches, (current): readonly [boolean, Watches] => {
					const found = current.get(block);

					return found === undefined ? [false, current] : [true, new Map([...current, [block, { ...found, fiber }]])];
				});

				// A `/background cancel` that came between registering and forking must not leave the fiber running.
				if (!registered)
					yield* Fiber.interrupt(fiber);

				yield* render;

				return true;
			});

			const start = Effect.fn("rex.watch-panes")(function* (request: WatchRequest, context: ExtensionContext) {
				yield* Ref.set(contextReference, context);

				const started: string[] = [];
				const already: string[] = [];

				for (const block of new Set(request.targets)) {
					const added = yield* startOne(block, request);

					(added ? started : already).push(block);
				}

				yield* render;

				const said = [
					started.length === 0 ? "" : `Watching ${started.join(", ")}.`,
					already.length === 0 ? "" : `Already watching ${already.join(", ")}.`,
				].filter((sentence) => sentence !== "");

				return reply(
					said.join(" "),
					request.targets.length === 1
						? { block: request.targets[0], started: started.length === 1 }
						: { blocks: [...started, ...already].join(", "), started: started.length },
				);
			});

			const cancel = (target: string) =>
				Effect.gen(function* () {
					const current = yield* list;
					const cancelled = current.filter((watch) => target === "all" || watch.block === target);

					// A watch interrupted before it ran never reaches its own cleanup, so the entry is removed here too.
					yield* Effect.forEach(cancelled, (watch) =>
						Effect.andThen(
							watch.fiber === undefined ? Effect.void : Fiber.interrupt(watch.fiber),
							Effect.suspend(() => finish(watch.block)),
						));
				});

			return Watcher.of({ start, list, cancel });
		}),
	);
}
