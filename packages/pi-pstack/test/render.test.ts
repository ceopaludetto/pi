import type { Tree, TreeFile } from "~/render";

import { assert, describe, it } from "@effect/vitest";
import * as Result from "effect/Result";

import { ADAPTER_LINE, cursorNamesOf, insertAdapterLine, render, ROUTE_KEY } from "~/render";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function file(text: string, executable = false): TreeFile {
	return { content: encoder.encode(text), executable };
}

function textAt(tree: Tree, path: string): string {
	return decoder.decode(tree.get(path)?.content);
}

function skill(name: string, body: string): string {
	return `---\nname: ${name}\ndescription: Test skill.\n---\n\n# ${name}\n\n${body}\n`;
}

const COMMIT = "0123456789abcdef";

const upstream: Tree = new Map([
	["skills/alpha/SKILL.md", file(skill("alpha", [
		"Spawn a `Task`.",
		"See [the pack](../../automations/pack/) and [notes](../../automations/notes.md#top).",
	].join(" ")))],
	["skills/alpha/run.sh", file("#!/bin/sh\n", true)],
	["skills/beta/SKILL.md", file(skill("beta", "Read [alpha](../alpha/SKILL.md) and [the web](https://example.com)."))],
	["agents/helper.md", file("# Helper\n")],
	["docs/guide/README.md", file("# Guide\n")],
	["README.md", file("# pstack\n")],
	["LICENSE", file("MIT\n")],
	["plugin.json", file("{\"version\":\"1.0.0\"}\n")],
	["automations/pack/README.md", file("# Pack\n")],
	["automations/notes.md", file("# Notes\n")],
]);

const options = { commit: COMMIT, adapter: "| `Task` | rex |" };

describe("insertAdapterLine", () => {
	it("puts the line under the first H1 with one blank line on each side", () => {
		const text = insertAdapterLine("intro\n# Title\n\n\nBody\n# Other\n");

		assert.strictEqual(text, `intro\n# Title\n\n${ADAPTER_LINE}\n\nBody\n# Other\n`);
	});
});

describe("cursorNamesOf", () => {
	const skills = ["alpha", "beta"];

	it("finds the Cursor names a skill uses", () => {
		assert.deepStrictEqual([...cursorNamesOf(upstream, "alpha", skills)], ["`Task`"]);
	});

	it("counts a sibling skill named without a link to it", () => {
		const tree: Tree = new Map([
			["skills/alpha/SKILL.md", file(skill("alpha", "Run the **beta** skill."))],
			["skills/beta/SKILL.md", file(skill("beta", "Run the **alpha** skill ([alpha](../alpha/SKILL.md))."))],
		]);

		assert.deepStrictEqual([...cursorNamesOf(tree, "alpha", skills)], [ROUTE_KEY]);
		assert.deepStrictEqual([...cursorNamesOf(tree, "beta", skills)], []);
	});
});

describe("render", () => {
	it("keeps only the skills, agents, guide, README, license and manifest", () => {
		const tree = Result.getOrThrow(render(upstream, options));

		assert.deepStrictEqual([...tree.keys()].sort(), [
			"LICENSE",
			"README.md",
			"agents/helper.md",
			"docs/guide/README.md",
			"plugin.json",
			"skills/alpha/SKILL.md",
			"skills/alpha/run.sh",
			"skills/beta/SKILL.md",
		]);
	});

	it("adds the adapter line only to skills that use Cursor names", () => {
		const tree = Result.getOrThrow(render(upstream, options));

		assert.include(textAt(tree, "skills/alpha/SKILL.md"), `# alpha\n\n${ADAPTER_LINE}\n\nSpawn`);
		assert.strictEqual(tree.get("skills/beta/SKILL.md"), upstream.get("skills/beta/SKILL.md"));
	});

	it("points links to files left out of the tree at GitHub at the commit", () => {
		const text = textAt(Result.getOrThrow(render(upstream, options)), "skills/alpha/SKILL.md");

		assert.include(text, `[the pack](https://github.com/cursor/plugins/tree/${COMMIT}/pstack/automations/pack)`);
		assert.include(text, `[notes](https://github.com/cursor/plugins/blob/${COMMIT}/pstack/automations/notes.md#top)`);
		assert.include(text, "[the Pi adapter](../../docs/harness/pi.md)");
	});

	it("keeps other files as they are, executable bit included", () => {
		const tree = Result.getOrThrow(render(upstream, options));

		assert.strictEqual(tree.get("skills/alpha/run.sh"), upstream.get("skills/alpha/run.sh"));
		assert.isTrue(tree.get("skills/alpha/run.sh")?.executable);
	});

	it("fails with every problem it finds", () => {
		const broken: Tree = new Map([
			...upstream,
			["skills/gamma/SKILL.md", file("---\nname: delta\ndescription: Test.\n---\n\nUse `AskQuestion`.\n")],
		]);

		const problems = Result.getOrThrowWith(Result.flip(render(broken, options)), () => "rendered");

		assert.deepStrictEqual(problems, [
			"skills/gamma/SKILL.md uses Cursor names but has no H1",
			"skills/gamma/SKILL.md has name \"delta\", not its directory name gamma",
			"the Pi adapter has no row for `AskQuestion`, used by gamma",
		]);
	});
});
