import { assert, describe, it } from "@effect/vitest";

import { environmentFrom, rexBinaryFrom } from "~/utilities/environment";

describe("environmentFrom", () => {
	it("is in Rex with REX_BLOCK alone, the block standing in for the session", () => {
		assert.deepStrictEqual(environmentFrom({ REX_BLOCK: "block:b" }).here, { session: "block:b", block: "block:b" });

		assert.deepStrictEqual(environmentFrom({ REX_SESSION: "", REX_BLOCK: "block:b" }).here, {
			session: "block:b",
			block: "block:b",
		});

		assert.deepStrictEqual(environmentFrom({ REX_SESSION: "session:s", REX_BLOCK: "block:b" }).here, {
			session: "session:s",
			block: "block:b",
		});
	});

	it("is outside Rex without REX_BLOCK", () => {
		assert.isUndefined(environmentFrom({ REX_SESSION: "session:s" }).here);
		assert.isUndefined(environmentFrom({ REX_BLOCK: "" }).here);
		assert.strictEqual(environmentFrom({}).shell, "/bin/zsh");
	});

	it("passes Pi's configuration directory on, when set", () => {
		assert.deepStrictEqual(environmentFrom({ PI_CODING_AGENT_DIR: "/demo/agent" }).inherited, {
			PI_CODING_AGENT_DIR: "/demo/agent",
		});

		assert.deepStrictEqual(environmentFrom({ PI_CODING_AGENT_DIR: "" }).inherited, {});
	});
});

describe("environmentFrom sessions", () => {
	it("keeps sessions in the agent directory Pi was given, else in ~/.pi/agent", () => {
		assert.deepStrictEqual(environmentFrom({ PI_CODING_AGENT_DIR: "/demo/agent" }).sessions, {
			agentDirectory: "/demo/agent",
			sessionDirectory: undefined,
		});

		assert.deepStrictEqual(environmentFrom({ HOME: "/home/me" }).sessions, {
			agentDirectory: "/home/me/.pi/agent",
			sessionDirectory: undefined,
		});
	});

	it("takes a session directory from the environment, when set", () => {
		assert.strictEqual(environmentFrom({ PI_CODING_AGENT_SESSION_DIR: "/s" }).sessions.sessionDirectory, "/s");
		assert.isUndefined(environmentFrom({ PI_CODING_AGENT_SESSION_DIR: "" }).sessions.sessionDirectory);
	});
});

describe("rexBinaryFrom", () => {
	it("uses REX_BIN_DIR when set, else rex on PATH", () => {
		assert.strictEqual(rexBinaryFrom({ REX_BIN_DIR: "/opt/rex/bin" }), "/opt/rex/bin/rex");
		assert.strictEqual(rexBinaryFrom({ REX_BIN_DIR: "" }), "rex");
		assert.strictEqual(rexBinaryFrom({}), "rex");
	});
});
