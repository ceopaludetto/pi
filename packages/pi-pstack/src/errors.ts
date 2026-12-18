import * as Schema from "effect/Schema";

function describeCause(cause: unknown): string {
	return cause instanceof Error ? cause.message : String(cause);
}

/** A git command exited nonzero or did not start. */
export class GitFailed extends Schema.TaggedError<GitFailed>()("GitFailed", {
	commandArguments: Schema.Array(Schema.String),
	standardError: Schema.String,
}) {
	public override get message(): string {
		return `git ${this.commandArguments.join(" ")} failed: ${this.standardError.trim() || "(no stderr)"}`;
	}
}

/** A file or directory of the package or of the upstream checkout could not be read, written or removed. */
export class FileSystemFailed extends Schema.TaggedError<FileSystemFailed>()("FileSystemFailed", {
	path: Schema.String,
	operation: Schema.Literals(["read", "write", "remove"]),
	cause: Schema.Defect(),
}) {
	public override get message(): string {
		return `Failed to ${this.operation} ${this.path}: ${describeCause(this.cause)}`;
	}
}

/** `upstream.json` or the upstream `plugin.json` does not have the shape the sync expects. */
export class ManifestInvalid extends Schema.TaggedError<ManifestInvalid>()("ManifestInvalid", {
	path: Schema.String,
	cause: Schema.Defect(),
}) {
	public override get message(): string {
		return `${this.path} is not a valid manifest: ${describeCause(this.cause)}`;
	}
}

/** The upstream tree cannot be adapted as it is: the adapter misses a Cursor name, or a skill breaks a convention. */
export class RenderFailed extends Schema.TaggedError<RenderFailed>()("RenderFailed", {
	problems: Schema.Array(Schema.String),
}) {
	public override get message(): string {
		return ["The upstream tree cannot be rendered:", ...this.problems.map((problem) => `- ${problem}`)].join("\n");
	}
}

/** `--check` found files that differ from a fresh rendering. */
export class TreeDrifted extends Schema.TaggedError<TreeDrifted>()("TreeDrifted", {
	paths: Schema.Array(Schema.String),
}) {
	public override get message(): string {
		return [
			`${this.paths.length} files differ from upstream (first 20):`,
			...this.paths.slice(0, 20).map((path) => `- pstack/${path}`),
			"Run the sync without --check to render them again.",
		].join("\n");
	}
}
