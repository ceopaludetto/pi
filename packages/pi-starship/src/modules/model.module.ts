import { bold, capitalizeFirst, cyan, dim, magenta } from "@ceo.paludetto/pi-utilities";

import { Module } from "~/utilities/types";

export class ModelModule extends Module {
	public override render(): string | null {
		const model = this.context.model;

		if (!model)
			return null;

		const subscription = this.context.modelRegistry.getProviderDisplayName(model.provider);
		const thinkingLevel = this.context.getThinkingLevel();

		const subscriptionLabel = `${bold(magenta(model.name))}${dim(" / ")}${subscription}`;

		return thinkingLevel !== "off"
			? `${subscriptionLabel}${dim(" (")}${cyan(capitalizeFirst(thinkingLevel))}${dim(")")}`
			: subscriptionLabel;
	}
}
