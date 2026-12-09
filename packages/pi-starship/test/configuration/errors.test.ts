import { describe, expect, test } from "vite-plus/test";

import { StarshipPromptError } from "../../src/configuration";

describe("StarshipPromptError", () => {
	test("unwraps an Error cause message", () => {
		const error = new StarshipPromptError({ cause: new Error("spawn starship ENOENT") });

		expect(error._tag).toBe("StarshipPromptError");
		expect(error.message).toBe("Failed to render starship prompt: spawn starship ENOENT");
	});

	test("stringifies a non-Error cause", () => {
		const error = new StarshipPromptError({ cause: "timed out" });

		expect(error.message).toBe("Failed to render starship prompt: timed out");
	});
});
