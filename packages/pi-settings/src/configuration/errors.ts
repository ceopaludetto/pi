import * as Schema from "effect/Schema";

function describeCause(cause: unknown): string {
	return cause instanceof Error ? cause.message : String(cause);
}

/** The plugin identifier is not a usable relative path segment. */
export class InvalidPluginNameError extends Schema.TaggedError<InvalidPluginNameError>()("InvalidPluginNameError", {
	plugin: Schema.String,
	reason: Schema.String,
}) {
	public override get message(): string {
		return `Invalid plugin name "${this.plugin}": ${this.reason}`;
	}
}

/** No `settings.json` exists for the plugin. */
export class SettingsNotFoundError extends Schema.TaggedError<SettingsNotFoundError>()("SettingsNotFoundError", {
	plugin: Schema.String,
	path: Schema.String,
}) {
	public override get message(): string {
		return `No settings found for "${this.plugin}" at ${this.path}`;
	}
}

/** The settings file exists but could not be read or written. */
export class SettingsIoError extends Schema.TaggedError<SettingsIoError>()("SettingsIoError", {
	plugin: Schema.String,
	path: Schema.String,
	operation: Schema.Literals(["read", "write"]),
	cause: Schema.Defect(),
}) {
	public override get message(): string {
		return `Failed to ${this.operation} settings at ${this.path}: ${describeCause(this.cause)}`;
	}
}

/** The settings file is not valid JSON. */
export class SettingsParseError extends Schema.TaggedError<SettingsParseError>()("SettingsParseError", {
	plugin: Schema.String,
	path: Schema.String,
	cause: Schema.Defect(),
}) {
	public override get message(): string {
		return `Invalid JSON in settings at ${this.path}: ${describeCause(this.cause)}`;
	}
}

const settingsIssueSchema = Schema.Struct({
	message: Schema.String,
	path: Schema.Array(Schema.String),
});

export type SettingsIssue = typeof settingsIssueSchema.Type;

/** The settings content does not satisfy the schema. `issues` lists every failing field. */
export class SettingsValidationError extends Schema.TaggedError<SettingsValidationError>()("SettingsValidationError", {
	plugin: Schema.String,
	path: Schema.String,
	issues: Schema.Array(settingsIssueSchema),
}) {
	public override get message(): string {
		const detail = this.issues
			.map((issue) => (issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
			.join("; ");

		return `Invalid settings at ${this.path}: ${detail}`;
	}
}

export type SettingsError
	= | InvalidPluginNameError
		| SettingsIoError
		| SettingsNotFoundError
		| SettingsParseError
		| SettingsValidationError;
