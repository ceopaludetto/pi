import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, assert, beforeEach, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ADAPTER_LINE } from "~/render";
import { synchronize } from "~/synchronize";

const GIT_OPTIONS = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];

let directory: string;
let repository: string;
let packageDirectory: string;

function git(...commandArguments: string[]): string {
	return execFileSync("git", [...GIT_OPTIONS, "-C", repository, ...commandArguments], { encoding: "utf8" }).trim();
}

function put(root: string, path: string, text: string, mode = 0o644) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), text);
	chmodSync(join(root, path), mode);
}

function commit(files: Readonly<Record<string, string>>): string {
	for (const [path, text] of Object.entries(files))
		put(repository, path, text, path.endsWith(".sh") ? 0o755 : 0o644);

	git("add", "--all");
	git("commit", "--quiet", "-m", "Update pstack");

	return git("rev-parse", "HEAD");
}

function read(path: string): string {
	return readFileSync(join(packageDirectory, "pstack", path), "utf8");
}

const SKILL = "---\nname: alpha\ndescription: Test.\n---\n\n# Alpha\n\nSpawn a `Task`.\n";

beforeEach(() => {
	directory = mkdtempSync(join(tmpdir(), "pi-pstack-test-"));
	repository = join(directory, "plugins");
	packageDirectory = join(directory, "package");

	mkdirSync(repository);
	execFileSync("git", ["init", "--quiet", "--initial-branch=main", repository]);

	commit({
		"pstack/skills/alpha/SKILL.md": SKILL,
		"pstack/skills/alpha/run.sh": "#!/bin/sh\n",
		"pstack/agents/helper.md": "# Helper\n",
		"pstack/docs/guide/README.md": "# Guide\n",
		"pstack/README.md": "# pstack\n",
		"pstack/LICENSE": "MIT\n",
		"pstack/plugin.json": "{\"version\":\"1.0.0\"}\n",
		"other/README.md": "# Not pstack\n",
	});

	put(packageDirectory, "pstack/docs/harness/pi.md", "| `Task` | rex |\n");
});

afterEach(() => {
	rmSync(directory, { recursive: true, force: true });
});

describe("synchronize", () => {
	it.effect("renders the upstream tree and records its source", () => Effect.gen(function* () {
		put(packageDirectory, "pstack/skills/removed/SKILL.md", "stale\n");

		const manifest = yield* synchronize({ packageDirectory, repository, check: false });

		assert.deepStrictEqual(manifest, { repository, commit: git("rev-parse", "HEAD"), version: "1.0.0" });
		assert.deepStrictEqual(JSON.parse(read("upstream.json")), manifest);
		assert.include(read("skills/alpha/SKILL.md"), `# Alpha\n\n${ADAPTER_LINE}\n`);
		assert.strictEqual(read("docs/harness/pi.md"), "| `Task` | rex |\n");
		assert.isTrue((statSync(join(packageDirectory, "pstack/skills/alpha/run.sh")).mode & 0o111) !== 0);
		assert.isFalse(existsSync(join(packageDirectory, "pstack/skills/removed")));
	}));

	it.effect("stays on the recorded commit until a ref is given", () => Effect.gen(function* () {
		const first = yield* synchronize({ packageDirectory, repository, check: false });

		commit({ "pstack/README.md": "# pstack, updated\n" });

		const again = yield* synchronize({ packageDirectory, check: false });
		const latest = yield* synchronize({ packageDirectory, ref: "main", check: false });

		assert.strictEqual(again.commit, first.commit);
		assert.notStrictEqual(latest.commit, first.commit);
		assert.strictEqual(read("README.md"), "# pstack, updated\n");
	}));

	it.effect("checks the tree without writing it, ignoring the adapter", () => Effect.gen(function* () {
		yield* synchronize({ packageDirectory, repository, check: false });

		put(packageDirectory, "pstack/docs/harness/pi.md", "| `Task` | rex panes |\n");
		yield* synchronize({ packageDirectory, check: true });

		put(packageDirectory, "pstack/agents/helper.md", "# Edited\n");
		put(packageDirectory, "pstack/skills/extra.md", "extra\n");

		const error = yield* Effect.flip(synchronize({ packageDirectory, check: true }));

		assert.strictEqual(error._tag, "TreeDrifted");
		assert.deepStrictEqual(error._tag === "TreeDrifted" ? error.paths : [], ["agents/helper.md", "skills/extra.md"]);
		assert.strictEqual(read("agents/helper.md"), "# Edited\n");
	}));

	it.effect("fails when the adapter misses a Cursor name", () => Effect.gen(function* () {
		put(packageDirectory, "pstack/docs/harness/pi.md", "nothing\n");

		const error = yield* Effect.flip(synchronize({ packageDirectory, repository, check: false }));

		assert.strictEqual(error._tag, "RenderFailed");
		assert.isFalse(existsSync(join(packageDirectory, "pstack/skills")));
	}));
});
