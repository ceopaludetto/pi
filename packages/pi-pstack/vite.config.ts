import { fileURLToPath } from "node:url";

import { defineConfig } from "vite-plus";

export default defineConfig({
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	test: {
		include: ["test/**/*.{test,spec}.?(c|m)[jt]s?(x)"],
		testTimeout: 60_000,
	},
});
