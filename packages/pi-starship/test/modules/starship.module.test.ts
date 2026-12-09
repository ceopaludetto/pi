import type { ModuleContext } from "../../src/utilities/types";

import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

import { StarshipModule } from "../../src/modules/starship.module";

const context = {
	cwd: tmpdir(),
	getStatuses: (): ReadonlyMap<string, string> => new Map(),
	getThinkingLevel: () => "off",
	getWidth: () => 100,
} as ModuleContext;

const originalPath = process.env.PATH;
let binaryDirectory: string;

beforeEach(async () => {
	binaryDirectory = await mkdtemp(join(tmpdir(), "pi-starship-bin-"));
	process.env.PATH = binaryDirectory;
});

afterEach(async () => {
	process.env.PATH = originalPath;
	await rm(binaryDirectory, { recursive: true, force: true });
});

async function installStarship(script: string): Promise<void> {
	const file = join(binaryDirectory, "starship");
	await writeFile(file, `#!/bin/sh\n${script}\n`, "utf8");
	await chmod(file, 0o755);
}

async function installStarshipOutput(output: string): Promise<void> {
	await installStarship(`printf '%s' '${output.replaceAll("'", "'\\''")}'`);
}

describe("StarshipModule", () => {
	test("renders nothing before the first refresh", () => {
		expect(new StarshipModule(context).render()).toBeNull();
	});

	test("renders only the first line of the starship prompt", async () => {
		await installStarshipOutput("~/code\nsecond line\n");
		const module = new StarshipModule(context);

		await module.refresh();

		expect(module.render()).toBe("~/code");
	});

	test("strips shell escapes and trailing color resets", async () => {
		await installStarshipOutput("\\[\u001B[1m\\]~/code\\[\u001B[0m\\]\n");
		const module = new StarshipModule(context);

		await module.refresh();

		expect(module.render()).toBe("\u001B[1m~/code");
	});

	test("passes the terminal width to starship", async () => {
		await installStarship("printf \"%s\" \"$2\"");
		const module = new StarshipModule(context);

		await module.refresh();

		expect(module.render()).toBe("--terminal-width=100");
	});

	test("renders nothing when the output is blank", async () => {
		await installStarshipOutput("\n");
		const module = new StarshipModule(context);

		await module.refresh();

		expect(module.render()).toBeNull();
	});

	test("renders nothing when starship fails", async () => {
		await installStarship("exit 1");
		const module = new StarshipModule(context);

		await module.refresh();

		expect(module.render()).toBeNull();
	});

	test("renders nothing when starship is not installed", async () => {
		const module = new StarshipModule(context);

		await module.refresh();

		expect(module.render()).toBeNull();
	});

	test("drops the previous prompt after a failed refresh", async () => {
		await installStarshipOutput("first");
		const module = new StarshipModule(context);
		await module.refresh();
		expect(module.render()).toBe("first");

		await installStarship("exit 1");
		await module.refresh();

		expect(module.render()).toBeNull();
	});
});
