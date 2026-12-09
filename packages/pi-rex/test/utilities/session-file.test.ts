import { assert, describe, it } from "@effect/vitest";
import * as Result from "effect/Result";

import {
	directoryNameOf,
	identifierOf,
	isSessionFile,
	lastReplyOf,
	parseResumeCommand,
	searchPlanOf,
} from "~/utilities/session-file";

const storage = { agentDirectory: "/home/me/.pi/agent", sessionDirectory: undefined };

type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };

const entry = (value: Record<string, Json>) => JSON.stringify({ type: "message", id: "a", parentId: null, ...value });

function assistant(content: Json, extra: Record<string, Json> = {}, timestamp = "2026-12-09T22:00:00.000Z") {
	return entry({ timestamp, message: { role: "assistant", content, ...extra } });
}

const user = (text: string) => entry({ message: { role: "user", content: text } });

describe("parseResumeCommand", () => {
	it("reads the session of the plain command Pi reports", () => {
		assert.deepStrictEqual(Result.getOrThrow(parseResumeCommand(["pi", "--session", "abc"])), {
			session: "abc",
			agentDirectory: undefined,
			sessionDirectory: undefined,
		});
	});

	it("reads the directories, and skips the restriction flags after them", () => {
		const command = ["pi", "--agent-dir", "/a", "--session-dir", "/s", "--session", "/s/x.jsonl", "-t", "read,grep"];

		assert.deepStrictEqual(Result.getOrThrow(parseResumeCommand(command)), {
			session: "/s/x.jsonl",
			agentDirectory: "/a",
			sessionDirectory: "/s",
		});
	});

	it("fails for a command without a session, or an option without a value", () => {
		assert.isTrue(Result.isFailure(parseResumeCommand(["pi"])));
		assert.isTrue(Result.isFailure(parseResumeCommand(["pi", "--session"])));
		assert.isTrue(Result.isFailure(parseResumeCommand(["pi", "--session", ""])));
	});
});

describe("directoryNameOf", () => {
	it("names a working directory as Pi does", () => {
		assert.strictEqual(directoryNameOf("/private/tmp"), "--private-tmp--");
		assert.strictEqual(directoryNameOf("/Users/me/Developer/JS/PI-rex"), "--Users-me-Developer-JS-PI-rex--");
		assert.strictEqual(directoryNameOf("C:\\work\\pi"), "--C--work-pi--");
	});
});

describe("searchPlanOf", () => {
	it("looks for a session id in the directory of the working directory, then under all of them", () => {
		const command = { session: "abc", agentDirectory: undefined, sessionDirectory: undefined };

		assert.deepStrictEqual(searchPlanOf(command, storage, "/private/tmp"), {
			identifier: "abc",
			file: undefined,
			directories: ["/home/me/.pi/agent/sessions/--private-tmp--"],
			root: "/home/me/.pi/agent/sessions",
		});
	});

	it("uses the agent directory of the command before the one of this Pi", () => {
		const plan = searchPlanOf({ session: "abc", agentDirectory: "/other", sessionDirectory: undefined }, storage, "/w");

		assert.deepStrictEqual(plan.directories, ["/other/sessions/--w--"]);
		assert.strictEqual(plan.root, "/other/sessions");
	});

	it("looks in a custom session directory, plain and by working directory, and nowhere else", () => {
		const plan = searchPlanOf({ session: "abc", agentDirectory: undefined, sessionDirectory: "/s" }, storage, "/w");

		assert.deepStrictEqual(plan.directories, ["/s", "/s/--w--"]);
		assert.isUndefined(plan.root);
	});

	it("takes the session directory of this Pi's own environment when the command names none", () => {
		const plan = searchPlanOf(
			{ session: "abc", agentDirectory: undefined, sessionDirectory: undefined },
			{ ...storage, sessionDirectory: "/mine" },
			undefined,
		);

		assert.deepStrictEqual(plan.directories, ["/mine"]);
	});

	it("goes straight to the file of a session named by path", () => {
		const plan = searchPlanOf(
			{ session: "/s/2026-12-09T22-06-36-425Z_01a2.jsonl", agentDirectory: undefined, sessionDirectory: undefined },
			storage,
			"/w",
		);

		assert.deepStrictEqual(plan, {
			identifier: "01a2",
			file: "/s/2026-12-09T22-06-36-425Z_01a2.jsonl",
			directories: [],
			root: undefined,
		});
	});
});

describe("isSessionFile and identifierOf", () => {
	it("match the name Pi gives a session file: the timestamp, an underscore and the id", () => {
		assert.isTrue(isSessionFile("2026-12-09T22-06-36-425Z_01a2.jsonl", "01a2"));
		assert.isFalse(isSessionFile("2026-12-09T22-06-36-425Z_x01a2.jsonl", "01a2"));
		assert.isFalse(isSessionFile("2026-12-09T22-06-36-425Z_01a2.json", "01a2"));
		assert.strictEqual(identifierOf("/s/2026-12-09T22-06-36-425Z_01a2.jsonl"), "01a2");
		assert.isUndefined(identifierOf("/s/notes.jsonl"));
	});
});

describe("lastReplyOf", () => {
	it("takes the last assistant message's text blocks, skipping thinking and tool calls", () => {
		const tail = [
			user("go"),
			assistant([{ type: "text", text: "old" }], { stopReason: "toolUse" }),
			assistant(
				[
					{ type: "thinking", thinking: "hm" },
					{ type: "text", text: "DONE" },
					{ type: "toolCall" },
					{ type: "text", text: "link" },
				],
				{ stopReason: "stop" },
				"2026-12-09T22:05:00.000Z",
			),
		].join("\n");

		assert.deepStrictEqual(lastReplyOf(tail, true), {
			kind: "Text",
			text: "DONE\nlink",
			timestamp: "2026-12-09T22:05:00.000Z",
			stopReason: "stop",
			promptPending: false,
		});
	});

	it("reads a message whose content is a plain string", () => {
		assert.include(lastReplyOf(assistant("plain"), true), { text: "plain" });
	});

	it("skips a message of tool calls only, and finds the text before it", () => {
		const tail = [
			assistant([{ type: "text", text: "before" }]),
			assistant([{ type: "toolCall" }], { stopReason: "toolUse" }),
		];

		assert.include(lastReplyOf(tail.join("\n"), true), { text: "before" });
	});

	it("marks a reply that a later prompt has not been answered after", () => {
		const tail = [assistant([{ type: "text", text: "first" }]), user("next")].join("\n");

		assert.include(lastReplyOf(tail, true), { text: "first", promptPending: true });
	});

	it("reports a last message that failed with no text, not an older reply", () => {
		const tail = [
			assistant([{ type: "text", text: "older" }]),
			user("next"),
			assistant([], { stopReason: "error", errorMessage: "429 rate limit" }),
		].join("\n");

		assert.deepStrictEqual(lastReplyOf(tail, true), {
			kind: "Failed",
			stopReason: "error",
			errorMessage: "429 rate limit",
			timestamp: "2026-12-09T22:00:00.000Z",
		});
	});

	it("does not take a failure from before a later prompt for the answer to it", () => {
		const tail = [assistant([], { stopReason: "aborted" }), user("again")].join("\n");

		assert.isUndefined(lastReplyOf(tail, true));
	});

	it("keeps the text of an aborted message and says how it ended", () => {
		assert.include(lastReplyOf(assistant([{ type: "text", text: "half" }], { stopReason: "aborted" }), true), {
			text: "half",
			stopReason: "aborted",
		});
	});

	it("skips lines that do not decode, such as the one Pi is writing, and other entries", () => {
		const tail = [
			assistant([{ type: "text", text: "kept" }]),
			JSON.stringify({ type: "model_change", id: "m" }),
			entry({ message: { role: "toolResult", content: [{ type: "text", text: "output" }] } }),
			"not json",
			`{"type":"message","message":{"role":"assist`,
			"",
		].join("\n");

		assert.include(lastReplyOf(tail, true), { text: "kept" });
	});

	it("drops the first line of a part of a file, which may be cut, and is undefined without a reply", () => {
		const cut = [assistant([{ type: "text", text: "cut off" }]), user("hi")].join("\n");

		assert.isUndefined(lastReplyOf(cut, false));
		assert.include(lastReplyOf(cut, true), { text: "cut off" });
		assert.isUndefined(lastReplyOf("", true));
	});
});
