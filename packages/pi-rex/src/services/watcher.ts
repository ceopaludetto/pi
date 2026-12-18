import type { Reply } from "./terminals";
import type { WatchOutcome } from "./watch-pane";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { BackgroundEntry } from "~/utilities/descriptions";
import type { SleepRequest, WatchRequest } from "~/utilities/types";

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
import { MESSAGE_TYPE, STATUS_KEY } from "~/configuration/settings";
import { PiApi } from "~/utilities/define-program";
import { formatDuration } from "~/utilities/duration";
import { cleanScreen } from "~/utilities/screen";

/** A watched pane or a sleep, running in the background. */
export type Watch = BackgroundEntry & {
	/** Undefined for the moment between registering the entry and forking it. */
	readonly fiber: Fiber.Fiber<void> | undefined;
};

type Watches = ReadonlyMap<string, Watch>;

const keyOf = (entry: BackgroundEntry): string => `${entry.kind}:${entry.name}`;

/**
 * The text of the footer status while panes are watched: the watches still running and every watch started since
 * the status was last empty, such as `●(2/5)` after three of five panes reported.
 */
export const statusText = (running: number, total: number): string => `●(${running}/${total})`;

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
 * Watches panes and runs sleeps in the background. Each runs on a fiber in the layer's scope, not in the turn that
 * started it: neither Esc on the main thread nor the end of the tool call stops it. `/background cancel` and the end
 * of the session do. One that was cancelled sends no report.
 */
export class Watcher extends Context.Service<Watcher, {
	/**
	 * Starts watching each pane of `request`, one watch each, and returns at once. When a pane's agent is done,
	 * blocked, errored or stalled, its program ends, or the time is up, its report arrives as a `rex` follow-up message.
	 */
	readonly start: (request: WatchRequest, context: ExtensionContext) => Effect.Effect<Reply>;
	/** Returns at once and sends a `rex` follow-up message when `request.milliseconds` have passed. */
	readonly sleep: (request: SleepRequest, context: ExtensionContext) => Effect.Effect<Reply>;
	readonly list: Effect.Effect<readonly Watch[]>;
	/** Stops the watches and sleeps named `target`, only those of `kind` when given, or all of them for `all`. */
	readonly cancel: (target: string, kind?: Watch["kind"]) => Effect.Effect<void>;
}>()("rex/Watcher") {
	public static readonly layer = Layer.effect(
		Watcher,
		Effect.gen(function* () {
			const pi = yield* PiApi;
			const terminals = yield* Terminals;
			const scope = yield* Effect.scope;
			const watches = yield* Ref.make<Watches>(new Map());
			const contextReference = yield* Ref.make<ExtensionContext | undefined>(undefined);
			const total = yield* Ref.make(0);
			const sleepCount = yield* Ref.make(0);

			const list = Effect.map(Ref.get(watches), (current) => [...current.values()]);

			/** Publishes the status for the watches that run now, or clears it and starts a new count when none does. */
			const render: Effect.Effect<void> = Effect.gen(function* () {
				const running = (yield* list).length;

				if (running === 0)
					yield* Ref.set(total, 0);

				const context = yield* Ref.get(contextReference);

				if (!context?.hasUI)
					return;

				context.ui.setStatus(STATUS_KEY, running === 0 ? undefined : statusText(running, yield* Ref.get(total)));
			});

			const finish = (key: string) =>
				Effect.andThen(
					Ref.update(watches, (current) => new Map([...current].filter(([name]) => name !== key))),
					render,
				);

			/** Delivers a report to the agent as a follow-up message that starts a turn. */
			const report = (content: string, details: Readonly<Record<string, string>>) =>
				Effect.sync(() =>
					pi.sendMessage(
						{ customType: MESSAGE_TYPE, content, display: true, details },
						{ deliverAs: "followUp", triggerTurn: true },
					));

			const elapsedSince = (startedAt: number) =>
				Effect.map(Clock.currentTimeMillis, (now) => formatDuration(now - startedAt));

			/**
			 * Registers `entry` and runs `work` for it on a fiber in the layer's scope; false when an entry of the same
			 * kind and name runs already.
			 */
			const launch = Effect.fnUntraced(function* (entry: BackgroundEntry, work: Effect.Effect<void>) {
				const key = keyOf(entry);

				const added = yield* Ref.modify(watches, (current): readonly [boolean, Watches] =>
					current.has(key) ? [false, current] : [true, new Map([...current, [key, { ...entry, fiber: undefined }]])]);

				if (!added)
					return false;

				yield* Ref.update(total, (count) => count + 1);

				const fiber = yield* work.pipe(Effect.ensuring(Effect.suspend(() => finish(key))), Effect.forkIn(scope));

				const registered = yield* Ref.modify(watches, (current): readonly [boolean, Watches] => {
					const found = current.get(key);

					return found === undefined ? [false, current] : [true, new Map([...current, [key, { ...found, fiber }]])];
				});

				// A `/background cancel` that came between registering and forking must not leave the fiber running.
				if (!registered)
					yield* Fiber.interrupt(fiber);

				yield* render;

				return true;
			});

			const watchOne = (block: string, request: WatchRequest) =>
				Effect.flatMap(Clock.currentTimeMillis, (startedAt) => {
					const say = (status: string, body: string) =>
						Effect.flatMap(elapsedSince(startedAt), (elapsed) =>
							report(`Rex pane "${block}" is ${status} after ${elapsed}:\n\n${body}`, { block, status }));

					return launch(
						{ kind: "Pane", name: block, startedAt },
						watchPane(block, request).pipe(
							Effect.provideService(Terminals, terminals),
							Effect.matchCauseEffect({
								onSuccess: (outcome) => say(outcome.status, bodyOf(outcome, request.lines)),
								onFailure: (cause) =>
									Cause.hasInterruptsOnly(cause) ? Effect.void : say("unreachable", reasonOf(cause)),
							}),
						),
					);
				});

			const start = Effect.fn("rex.watch-panes")(function* (request: WatchRequest, context: ExtensionContext) {
				yield* Ref.set(contextReference, context);

				const started: string[] = [];
				const already: string[] = [];

				for (const block of new Set(request.targets)) {
					const added = yield* watchOne(block, request);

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

			const sleep = Effect.fn("rex.sleep")(function* (request: SleepRequest, context: ExtensionContext) {
				yield* Ref.set(contextReference, context);

				const name = request.label ?? `sleep-${yield* Ref.updateAndGet(sleepCount, (count) => count + 1)}`;
				const startedAt = yield* Clock.currentTimeMillis;
				const note = request.note === undefined ? "" : `\n\n${request.note}`;

				const wake = Effect.sleep(request.milliseconds).pipe(
					Effect.andThen(elapsedSince(startedAt)),
					Effect.flatMap((elapsed) => report(`Rex sleep "${name}" is over after ${elapsed}.${note}`, { sleep: name })),
				);

				const added = yield* launch({ kind: "Sleep", name, startedAt, endsAt: startedAt + request.milliseconds }, wake);

				if (!added)
					return reply(`Already sleeping as "${name}".`, { sleep: name, started: false });

				return reply(
					[
						`Sleeping as "${name}" for ${formatDuration(request.milliseconds)}: a rex message wakes you then.`,
						" Keep working, or end the turn.",
					].join(""),
					{ sleep: name, started: true },
				);
			});

			const cancel = (target: string, kind?: Watch["kind"]) =>
				Effect.gen(function* () {
					const current = yield* list;
					const cancelled = current.filter((watch) =>
						target === "all" || (watch.name === target && (kind === undefined || watch.kind === kind)));

					// A watch interrupted before it ran never reaches its own cleanup, so the entry is removed here too.
					yield* Effect.forEach(cancelled, (watch) =>
						Effect.andThen(
							watch.fiber === undefined ? Effect.void : Fiber.interrupt(watch.fiber),
							Effect.suspend(() => finish(keyOf(watch))),
						));
				});

			return Watcher.of({ start, sleep, list, cancel });
		}),
	);
}
