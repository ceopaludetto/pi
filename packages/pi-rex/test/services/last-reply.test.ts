import type { SessionFiles } from "~/services/session-files";

import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { NoReplyYet } from "~/configuration/errors";
import { lastReply } from "~/services/last-reply";

const storage = { agentDirectory: "/agent", sessionDirectory: undefined };
const command = { session: "one", agentDirectory: undefined, sessionDirectory: undefined };
const file = "/agent/sessions/--w--/2026-12-09T22-00-00-000Z_one.jsonl";

function line(role: string, text: string) {
	return JSON.stringify({ type: "message", message: { role, content: [{ type: "text", text }] } });
}

function filesOf(text: string) {
	const asked: number[] = [];

	const service: SessionFiles["Service"] = {
		find: () => Effect.succeed(file),
		tail: (_file, bytes) => {
			asked.push(bytes);

			return Effect.succeed({ text: text.slice(-bytes), isWhole: bytes >= text.length });
		},
	};

	return { service, asked };
}

describe("lastReply", () => {
	it.effect("reads the end of the file once when the reply is there, and names the session by its file", () =>
		Effect.gen(function* () {
			const { service, asked } = filesOf([line("user", "go"), line("assistant", "DONE")].join("\n"));
			const found = yield* lastReply(service, storage, "agent", command, "/w");

			assert.strictEqual(found.file, file);
			assert.strictEqual(found.session, "one");
			assert.include(found.reply, { kind: "Text", text: "DONE" });
			assert.deepStrictEqual(asked, [65_536]);
		}));

	it.effect("reads eight times more each time until it finds a reply", () =>
		Effect.gen(function* () {
			const filler = line("toolResult", "x".repeat(300_000));
			const { service, asked } = filesOf([line("assistant", "early"), filler, line("user", "next")].join("\n"));
			const found = yield* lastReply(service, storage, "agent", command, "/w");

			assert.include(found.reply, { text: "early", promptPending: true });
			assert.deepStrictEqual(asked, [65_536, 524_288]);
		}));

	it.effect("fails once the whole file has been read and holds no reply", () =>
		Effect.gen(function* () {
			const { service, asked } = filesOf(line("user", "go"));
			const error = yield* Effect.flip(lastReply(service, storage, "agent", command, "/w"));

			assert.deepStrictEqual(error, new NoReplyYet({ label: "agent", file }));
			assert.deepStrictEqual(asked, [65_536]);
		}));
});
