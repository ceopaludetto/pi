import type { BuiltinModuleName, ModuleName, StatusModuleName } from "~/configuration";
import type { Module, ModuleContext } from "~/utilities/types";

import { ModelModule } from "./model.module";
import { StarshipModule } from "./starship.module";
import { StatusModule } from "./status.module";
import { TokensModule } from "./tokens.module";
import { WorkingModule } from "./working.module";
import { STATUS_MODULE_PREFIX } from "~/configuration";

const BUILTIN_MODULES: Record<BuiltinModuleName, (context: ModuleContext) => Module> = {
	model: (context) => new ModelModule(context),
	starship: (context) => new StarshipModule(context),
	tokens: (context) => new TokensModule(context),
	working: (context) => new WorkingModule(context),
};

function isStatusModuleName(name: ModuleName): name is StatusModuleName {
	return name.startsWith(STATUS_MODULE_PREFIX);
}

/** Creates the footer module a settings entry names, such as `model` or `status:rex-watch`. */
export function createModule(name: ModuleName, context: ModuleContext): Module {
	if (isStatusModuleName(name))
		return new StatusModule(context, name.slice(STATUS_MODULE_PREFIX.length));

	return BUILTIN_MODULES[name](context);
}
