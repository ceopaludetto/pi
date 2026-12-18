import { assert, describe, it } from "@effect/vitest";

import {
	describeBackground,
	describeCondition,
	describeLastReply,
	describeListeners,
	describeStatus,
	describeTab,
} from "~/utilities/descriptions";

describe("describeBackground", () => {
	it("lists each pane with its elapsed time, and each sleep with the time left, separated by a dot", () => {
		const entries = [
			{ kind: "Pane", name: "A1", startedAt: 0 },
			{ kind: "Pane", name: "A2", startedAt: 30_000 },
			{ kind: "Sleep", name: "ci", startedAt: 5000, endsAt: 305_000 },
		] as const;

		assert.strictEqual(describeBackground(entries, 65_000), "A1 1m05s · A2 35s · sleep ci 1m00s, wakes in 4m00s");
	});

	it("rounds the time left up, so a sleep that just started shows its whole length", () => {
		const sleep = { kind: "Sleep", name: "ci", startedAt: 0, endsAt: 60_000 } as const;

		assert.strictEqual(describeBackground([sleep], 1), "sleep ci 0s, wakes in 1m00s");
	});
});

describe("describeStatus", () => {
	it("names the app, the state, what it waits for and its message", () => {
		const status = {
			state: "blocked",
			updatedAt: 1,
			app: "pi",
			message: "Need input",
			waitingFor: "question",
		} as const;

		assert.strictEqual(describeStatus(status), "pi blocked on question: Need input");
		assert.strictEqual(describeStatus(undefined), "no status reported");
	});
});

describe("describeTab", () => {
	it("names the tab of a pane", () => {
		assert.strictEqual(describeTab("Wave 1", "A1 Login"), " [tab \"Wave 1\"]");
	});

	it("leaves out a tab nobody named, one named like the pane, and one that is unknown", () => {
		assert.strictEqual(describeTab("Window b50ed3b7", "shell"), "");
		assert.strictEqual(describeTab("reviewer", "reviewer"), "");
		assert.strictEqual(describeTab(undefined, "shell"), "");
		assert.strictEqual(describeTab("Window of work", "shell"), " [tab \"Window of work\"]");
	});
});

describe("describeLastReply", () => {
	const text = { kind: "Text", text: "DONE https://example.test/1", timestamp: undefined, stopReason: "stop" } as const;

	it("is the text of the reply alone when nothing qualifies it", () => {
		assert.strictEqual(describeLastReply({ ...text, promptPending: false }, "/s/f.jsonl", "done"), text.text);
	});

	it("says when the agent is still working or the latest prompt has no reply yet", () => {
		assert.strictEqual(
			describeLastReply({ ...text, promptPending: true }, "/s/f.jsonl", "working"),
			[
				"[The agent is still working; this may not be its final message.]",
				"[The latest prompt has no reply yet; this is the one before it.]",
				text.text,
			].join("\n"),
		);
	});

	it("says how an aborted reply ended", () => {
		assert.include(
			describeLastReply({ ...text, stopReason: "aborted", promptPending: false }, "/s/f.jsonl", "idle"),
			"[This reply ended with aborted.]",
		);
	});

	it("cuts a reply to Pi's output limit, keeping the end, and names the session file", () => {
		const long = `${"x".repeat(200_000)}\nlast line`;
		const described = describeLastReply({ ...text, text: long, promptPending: false }, "/s/f.jsonl", "done");

		assert.include(described, "[showing the last 50.0KB of 195.3KB of the reply;");
		assert.include(described, "the session file /s/f.jsonl has all of it]");
		assert.isTrue(described.endsWith("last line"));
	});

	it("reports a last message that failed and has no text", () => {
		const failed = { kind: "Failed", stopReason: "error", errorMessage: "429", timestamp: undefined } as const;

		assert.strictEqual(
			describeLastReply(failed, "/s/f.jsonl", "error"),
			"[The agent's last message ended with error: 429, and has no text.]",
		);
	});
});

describe("describeCondition and describeListeners", () => {
	it("reads a condition as a reply names it", () => {
		assert.strictEqual(describeCondition({ kind: "Exit" }), "its program exiting");
		assert.strictEqual(describeCondition({ kind: "Port", port: "any" }), "listening on any TCP port");
		assert.strictEqual(describeCondition({ kind: "Port", port: 80 }), "listening on TCP port 80");
		assert.strictEqual(describeCondition({ kind: "State", states: ["done", "error"] }), "state done or error");

		assert.strictEqual(
			describeCondition({ kind: "StateOrExit", states: ["working"] }),
			"state working, or its program exiting",
		);
	});

	it("lists the listeners, or none", () => {
		assert.strictEqual(describeListeners([]), "none");

		assert.strictEqual(
			describeListeners([{ port: 4321, address: "::", processIdentifier: 1 }]),
			"4321 on ::",
		);
	});
});
