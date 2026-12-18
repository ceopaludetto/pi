import type { Tree, TreeFile } from "./render.ts";

import { Buffer } from "node:buffer";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import { FileSystemFailed, GitFailed, ManifestInvalid, RenderFailed, TreeDrifted } from "./errors.ts";
import { ADAPTER_PATH, render, SOURCE_DIRECTORIES, SOURCE_FILES } from "./render.ts";

export const DEFAULT_REPOSITORY = "https://github.com/cursor/plugins";

/** The directory of the package that holds the Pi tree. */
export const TREE_DIRECTORY = "pstack";

/** The file of the Pi tree that records where it came from. */
export const MANIFEST_PATH = "upstream.json";

/** The source of the Pi tree, written to `pstack/upstream.json`. */
export const UpstreamManifestSchema = Schema.Struct({
	repository: Schema.String,
	commit: Schema.String,
	version: Schema.String,
});

export type UpstreamManifest = typeof UpstreamManifestSchema.Type;

const PluginManifest = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

export type SynchronizeOptions = {
	/** The package root, which holds `pstack/`. */
	readonly packageDirectory: string;
	/** A git URL or path of `cursor/plugins`. Defaults to the recorded repository, then GitHub. */
	readonly repository?: string | undefined;
	/** The commit, branch or tag to render. Defaults to the recorded commit, then `main`. */
	readonly ref?: string | undefined;
	/** Compare the tree on disk with a fresh rendering instead of writing it. */
	readonly check: boolean;
};

const SKIPPED_NAMES = new Set([".DS_Store", "node_modules"]);

function codeOf(cause: unknown): string | undefined {
	return Predicate.hasProperty(cause, "code") && Predicate.isString(cause.code) ? cause.code : undefined;
}

function git(commandArguments: readonly string[]) {
	return Effect.callback<string, GitFailed>((resume) => {
		execFile("git", [...commandArguments], { maxBuffer: 16 * 1024 * 1024 }, (error, standardOutput, standardError) => {
			resume(error === null
				? Effect.succeed(standardOutput.trim())
				: Effect.fail(new GitFailed({ commandArguments, standardError: standardError || error.message })));
		});
	});
}

function failure(path: string, operation: "read" | "write" | "remove") {
	return (cause: unknown) => new FileSystemFailed({ path, operation, cause });
}

/** The files under `root` by their path from it, without `.DS_Store` and `node_modules`. */
const readTree = Effect.fnUntraced(function* (root: string) {
	const entries = yield* Effect.tryPromise({
		try: () => readdir(root, { recursive: true, withFileTypes: true }),
		catch: failure(root, "read"),
	});

	const files = entries.flatMap((entry) => entry.isFile() ? [join(entry.parentPath, entry.name)] : []);
	const kept = files.filter((file) => !file.slice(root.length + 1).split("/").some((name) => SKIPPED_NAMES.has(name)));

	const tree = yield* Effect.forEach(kept, (file) => Effect.tryPromise({
		try: async () => {
			const [content, information] = await Promise.all([readFile(file), stat(file)]);

			return [file.slice(root.length + 1), { content, executable: (information.mode & 0o111) !== 0 }] as const;
		},
		catch: failure(file, "read"),
	}), { concurrency: 32 });

	return new Map<string, TreeFile>(tree);
});

const writeTree = Effect.fnUntraced(function* (root: string, tree: Tree) {
	yield* Effect.forEach([...tree], ([path, file]) => Effect.tryPromise({
		try: async () => {
			const target = join(root, path);

			await mkdir(dirname(target), { recursive: true });
			await writeFile(target, file.content);
			await chmod(target, file.executable ? 0o755 : 0o644);
		},
		catch: failure(join(root, path), "write"),
	}), { concurrency: 32, discard: true });
});

/** The manifest the last sync wrote, none before the first one. */
const readManifest = Effect.fnUntraced(function* (path: string) {
	const text = yield* Effect.tryPromise({ try: () => readFile(path, "utf8"), catch: failure(path, "read") }).pipe(
		Effect.catchIf((error) => codeOf(error.cause) === "ENOENT", () => Effect.succeed(undefined)),
	);

	if (text === undefined)
		return undefined;

	return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(UpstreamManifestSchema))(text).pipe(
		Effect.mapError((cause) => new ManifestInvalid({ path, cause })),
	);
});

/** A checkout of `pstack/` at `ref` in a temporary directory, removed when the scope closes. */
const checkout = Effect.fnUntraced(function* (repository: string, ref: string) {
	const directory = yield* Effect.acquireRelease(
		Effect.tryPromise({
			try: () => mkdtemp(join(tmpdir(), "pi-pstack-")),
			catch: failure(tmpdir(), "write"),
		}),
		(created) => Effect.ignore(Effect.tryPromise(() => rm(created, { recursive: true, force: true }))),
	);

	yield* git(["clone", "--quiet", "--filter=blob:none", "--no-checkout", repository, directory]);
	yield* git(["-C", directory, "sparse-checkout", "set", TREE_DIRECTORY]);
	yield* git(["-C", directory, "checkout", "--quiet", ref]);

	const commit = yield* git(["-C", directory, "rev-parse", "HEAD"]);

	return { root: join(directory, TREE_DIRECTORY), commit };
});

function differences(expected: Tree, actual: Tree): readonly string[] {
	return [...new Set([...expected.keys(), ...actual.keys()])].sort().filter((path) => {
		const want = expected.get(path);
		const have = actual.get(path);

		return want === undefined
			|| have === undefined
			|| want.executable !== have.executable
			|| Buffer.compare(want.content, have.content) !== 0;
	});
}

/**
 * Renders `pstack/` of `cursor/plugins` at a ref into the package's `pstack/` directory, or with `check` compares the
 * directory with that rendering. The hand-written `pstack/docs/harness/` directory is never written or compared.
 * Fails when git fails, the adapter misses a Cursor name, or, with `check`, any generated file differs.
 */
export const synchronize = Effect.fn("synchronize")(function* (options: SynchronizeOptions) {
	const treeDirectory = join(options.packageDirectory, TREE_DIRECTORY);
	const manifestPath = join(treeDirectory, MANIFEST_PATH);
	const adapterPath = join(treeDirectory, ADAPTER_PATH);

	const recorded = yield* readManifest(manifestPath);
	const repository = options.repository ?? recorded?.repository ?? DEFAULT_REPOSITORY;
	const ref = options.ref ?? recorded?.commit ?? "main";

	const source = yield* checkout(repository, ref);
	const upstream = yield* readTree(source.root);
	const adapter = yield* Effect.tryPromise({
		try: () => readFile(adapterPath, "utf8"),
		catch: failure(adapterPath, "read"),
	});

	const rendered = yield* Effect.fromResult(render(upstream, { commit: source.commit, adapter })).pipe(
		Effect.mapError((problems) => new RenderFailed({ problems })),
	);

	const pluginPath = join(source.root, "plugin.json");
	const pluginText = new TextDecoder().decode(rendered.get("plugin.json")?.content);
	const plugin = yield* Schema.decodeUnknownEffect(PluginManifest)(pluginText).pipe(
		Effect.mapError((cause) => new ManifestInvalid({ path: pluginPath, cause })),
	);

	const manifest: UpstreamManifest = { repository, commit: source.commit, version: plugin.version };
	const content = new TextEncoder().encode(`${JSON.stringify(manifest, null, "\t")}\n`);
	const tree: Tree = new Map([...rendered, [MANIFEST_PATH, { content, executable: false }]]);

	if (options.check) {
		const onDisk = yield* readTree(treeDirectory);
		const generated = new Map([...onDisk].filter(([path]) => !path.startsWith(`${dirname(ADAPTER_PATH)}/`)));
		const drifted = differences(tree, generated);

		if (drifted.length > 0)
			return yield* new TreeDrifted({ paths: drifted });

		yield* Console.log(`pstack/ matches cursor/plugins ${source.commit} (pstack ${plugin.version}).`);

		return manifest;
	}

	yield* Effect.forEach(
		[...SOURCE_DIRECTORIES, ...SOURCE_FILES, MANIFEST_PATH],
		(path) => Effect.tryPromise({
			try: () => rm(join(treeDirectory, path), { recursive: true, force: true }),
			catch: failure(join(treeDirectory, path), "remove"),
		}),
		{ discard: true },
	);

	yield* writeTree(treeDirectory, tree);
	yield* Console.log(`Rendered ${tree.size} files from cursor/plugins ${source.commit} (pstack ${plugin.version}).`);

	return manifest;
}, Effect.scoped);
