import type { StarshipSettings } from "./configuration";
import type { Module, ModuleContext } from "./utilities/types";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

import { dim } from "@ceo.paludetto/pi-utilities";
import * as Effect from "effect/Effect";

import { DEFAULT_STARSHIP_SETTINGS, starshipSettings } from "./configuration";
import { createModule } from "./modules";
import { layoutFooterLine } from "./utilities/footer-line";
import { createWorkingTracker } from "./utilities/working";

const MODULE_SEPARATOR = dim(" ⋅ ");

function loadSettings(context: ExtensionContext): Promise<StarshipSettings> {
	return Effect.runPromise(
		starshipSettings.load.pipe(
			Effect.catch((error) => Effect.sync(() => {
				context.ui.notify(`pi-starship uses its default layout: ${error.message}`, "warning");

				return DEFAULT_STARSHIP_SETTINGS;
			})),
		),
	);
}

function renderModules(modules: Module[]): string {
	return modules
		.flatMap((item) => item.render() ?? [])
		.join(MODULE_SEPARATOR);
}

// Pi loads extensions through their default export.
// ast-grep-ignore: no-default-exports-typescript
export default function StarshipExtension(pi: ExtensionAPI) {
	let thinkingLevel = "off";
	let lastRenderWidth = 120;
	let requestRender: (() => void) | undefined;
	let refreshAll: (() => Promise<void>) | undefined;
	let extensionStatuses: ReadonlyMap<string, string> = new Map();
	const working = createWorkingTracker(() => requestRender?.());

	pi.on("session_start", async (_, context) => {
		thinkingLevel = pi.getThinkingLevel();

		const settings = await loadSettings(context);

		const moduleContext = Object.defineProperties({
			getStatuses: () => extensionStatuses,
			getThinkingLevel: () => thinkingLevel,
			getWidth: () => lastRenderWidth,
			getWorking: working.state,
		}, Object.getOwnPropertyDescriptors(context)) as ModuleContext;

		const leftModules = settings.left.map((name) => createModule(name, moduleContext));
		const rightModules = settings.right.map((name) => createModule(name, moduleContext));
		const allModules = [...leftModules, ...rightModules];

		// The working module replaces pi's working row, so both do not show at once.
		if ([...settings.left, ...settings.right].includes("working"))
			context.ui.setWorkingVisible(false);

		refreshAll = async () => {
			await Promise.all(allModules.map((item) => item.refresh()));
			requestRender?.();
		};

		await refreshAll();

		context.ui.setFooter((tui, _, data) => {
			requestRender = () => tui.requestRender();
			const unsubscribe = data.onBranchChange(() => refreshAll?.());

			return {
				dispose: unsubscribe,
				invalidate() {},

				render(width: number): string[] {
					extensionStatuses = data.getExtensionStatuses();

					if (width !== lastRenderWidth) {
						lastRenderWidth = width;

						for (const item of leftModules)
							item.refresh();
					}

					const left = renderModules(leftModules);
					const right = renderModules(rightModules);

					return [layoutFooterLine(left, right, width, settings.horizontalPadding)];
				},
			};
		});
	});

	pi.on("agent_start", () => {
		working.start();
	});

	pi.on("agent_end", () => {
		refreshAll?.();
	});

	// agent_end can be followed by retries, compaction or queued messages; agent_settled is the final idle point.
	pi.on("agent_settled", () => {
		working.stop();
	});

	pi.on("session_shutdown", () => {
		working.stop();
	});

	pi.on("thinking_level_select", (event, _) => {
		thinkingLevel = event.level;
		requestRender?.();
	});

	pi.on("model_select", () => {
		requestRender?.();
	});
}
