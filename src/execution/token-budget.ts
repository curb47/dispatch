/**
 * Token budget tracker.
 *
 * Tracks cumulative token usage across agent loop iterations and
 * provides pre-turn budget checks. When the budget is nearly
 * exhausted, signals "wrap up" mode so the agent can conclude
 * gracefully rather than being hard-killed.
 */

import type { TokenUsage } from "../providers/types";
import { TokenBudgetExhaustedError } from "../shared/errors";

/** Threshold: enter wrap-up mode when 80% of budget is consumed. */
const WRAP_UP_THRESHOLD = 0.8;

export class TokenBudget {
	private inputTokens = 0;
	private outputTokens = 0;

	constructor(private readonly maxTokens: number) {}

	get totalTokens(): number {
		return this.inputTokens + this.outputTokens;
	}

	get usage(): TokenUsage {
		return {
			inputTokens: this.inputTokens,
			outputTokens: this.outputTokens,
		};
	}

	/** Record token usage from a completed LLM turn. */
	record(usage: TokenUsage): void {
		this.inputTokens += usage.inputTokens;
		this.outputTokens += usage.outputTokens;
	}

	/** True when usage exceeds the wrap-up threshold but not the hard limit. */
	shouldWrapUp(): boolean {
		if (this.maxTokens <= 0) return false;
		return this.totalTokens >= this.maxTokens * WRAP_UP_THRESHOLD;
	}

	/** True when the budget is fully exhausted. */
	isExhausted(): boolean {
		if (this.maxTokens <= 0) return false;
		return this.totalTokens >= this.maxTokens;
	}

	/** Throws if the budget is exhausted. Call before each LLM turn. */
	checkBudget(): void {
		if (this.isExhausted()) {
			throw new TokenBudgetExhaustedError(this.maxTokens, this.totalTokens);
		}
	}
}
