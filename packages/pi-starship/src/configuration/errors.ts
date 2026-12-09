import * as Schema from "effect/Schema";

/** Rendering the starship prompt through the `starship` CLI failed. */
export class StarshipPromptError extends Schema.TaggedError<StarshipPromptError>()("StarshipPromptError", {
	cause: Schema.Defect(),
}) {
	public override get message(): string {
		const detail = this.cause instanceof Error ? this.cause.message : String(this.cause);

		return `Failed to render starship prompt: ${detail}`;
	}
}
