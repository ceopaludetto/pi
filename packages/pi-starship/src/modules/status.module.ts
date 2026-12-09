import type { ModuleContext } from "~/utilities/types";

import { Module } from "~/utilities/types";

const LINE_BREAKS_PATTERN = /[\r\n\t]+/g;

/** Renders the text another extension published with `ctx.ui.setStatus(key, text)`. */
export class StatusModule extends Module {
	public constructor(context: ModuleContext, private readonly key: string) {
		super(context);
	}

	public override render(): string | null {
		const status = this.context.getStatuses().get(this.key)?.replace(LINE_BREAKS_PATTERN, " ").trim();

		return status || null;
	}
}
