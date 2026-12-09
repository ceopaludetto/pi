import type { ContextUsage, SessionEntry } from "@earendil-works/pi-coding-agent";

import { cyan, dim, formatTokenCount, green, magenta, yellow } from "@ceo.paludetto/pi-utilities";

import { Module } from "~/utilities/types";

const CACHE_SYMBOL = "⛁";

type UsageSummary = {
	input: number;
	output: number;
	cost: number;
	reportsCache: boolean;
	latestCacheHitRate: number | undefined;
};

function summarizeUsage(branch: SessionEntry[]): UsageSummary {
	const summary: UsageSummary = { input: 0, output: 0, cost: 0, reportsCache: false, latestCacheHitRate: undefined };

	for (const entry of branch) {
		if (entry.type !== "message" || entry.message.role !== "assistant")
			continue;

		const { cacheRead, cacheWrite, cost, input, output } = entry.message.usage;
		const promptTokens = input + cacheRead + cacheWrite;

		summary.input += input;
		summary.output += output;
		summary.cost += cost.total;
		summary.reportsCache ||= cacheRead > 0 || cacheWrite > 0;
		summary.latestCacheHitRate = promptTokens > 0 ? (cacheRead / promptTokens) * 100 : undefined;
	}

	return summary;
}

/** Formats context usage as `<percent>%/<context window>`, such as `10.5%/1.0M`. */
export function formatContextUsage(usage: ContextUsage): string {
	const percent = usage.percent === null ? "?" : `${usage.percent.toFixed(1)}%`;

	return `${percent}/${formatTokenCount(usage.contextWindow)}`;
}

export class TokensModule extends Module {
	public override render(): string | null {
		const usage = summarizeUsage(this.context.sessionManager.getBranch());

		if (usage.input === 0 && usage.output === 0)
			return null;

		const segments = [
			[
				cyan(`↑${formatTokenCount(usage.input)}`),
				green(`↓${formatTokenCount(usage.output)}`),
				yellow(`$${usage.cost.toFixed(3)}`),
			].join(dim("/")),
		];

		const contextUsage = this.context.getContextUsage();

		if (contextUsage)
			segments.push(formatContextUsage(contextUsage));

		if (usage.reportsCache && usage.latestCacheHitRate !== undefined)
			segments.push(magenta(`${CACHE_SYMBOL}${usage.latestCacheHitRate.toFixed(1)}%`));

		return segments.join(" ");
	}
}
