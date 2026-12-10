import { cyan } from "@ceo.paludetto/pi-utilities";

import { Module } from "~/utilities/types";

/** Shows a spinner while the agent runs, in place of pi's working row. */
export class WorkingModule extends Module {
	public override render(): string | null {
		const working = this.context.getWorking();

		if (!working)
			return null;

		return cyan(working.frame);
	}
}
