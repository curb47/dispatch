import { describe, expect, it } from "bun:test";
import { TokenBudget } from "../token-budget";
import { TokenBudgetExhaustedError } from "../../shared/errors";

describe("TokenBudget", () => {
	describe("tracking", () => {
		it("starts at zero tokens", () => {
			const budget = new TokenBudget(10000);
			expect(budget.totalTokens).toBe(0);
			expect(budget.usage.inputTokens).toBe(0);
			expect(budget.usage.outputTokens).toBe(0);
		});

		it("accumulates usage across multiple records", () => {
			const budget = new TokenBudget(10000);
			budget.record({ inputTokens: 100, outputTokens: 50 });
			budget.record({ inputTokens: 200, outputTokens: 75 });

			expect(budget.usage.inputTokens).toBe(300);
			expect(budget.usage.outputTokens).toBe(125);
			expect(budget.totalTokens).toBe(425);
		});
	});

	describe("shouldWrapUp", () => {
		it("returns false when under 80% of budget", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 300, outputTokens: 100 }); // 40%
			expect(budget.shouldWrapUp()).toBe(false);
		});

		it("returns true when at exactly 80% of budget", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 500, outputTokens: 300 }); // 80%
			expect(budget.shouldWrapUp()).toBe(true);
		});

		it("returns true when over 80% of budget", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 600, outputTokens: 300 }); // 90%
			expect(budget.shouldWrapUp()).toBe(true);
		});

		it("returns false when maxTokens is 0 (unlimited)", () => {
			const budget = new TokenBudget(0);
			budget.record({ inputTokens: 999999, outputTokens: 999999 });
			expect(budget.shouldWrapUp()).toBe(false);
		});
	});

	describe("isExhausted", () => {
		it("returns false when under budget", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 400, outputTokens: 400 }); // 80%
			expect(budget.isExhausted()).toBe(false);
		});

		it("returns true when at exactly budget", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 500, outputTokens: 500 }); // 100%
			expect(budget.isExhausted()).toBe(true);
		});

		it("returns true when over budget", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 700, outputTokens: 500 }); // 120%
			expect(budget.isExhausted()).toBe(true);
		});

		it("returns false when maxTokens is 0 (unlimited)", () => {
			const budget = new TokenBudget(0);
			budget.record({ inputTokens: 999999, outputTokens: 999999 });
			expect(budget.isExhausted()).toBe(false);
		});
	});

	describe("checkBudget", () => {
		it("does not throw when under budget", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 100, outputTokens: 100 });
			expect(() => budget.checkBudget()).not.toThrow();
		});

		it("throws TokenBudgetExhaustedError when exhausted", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 600, outputTokens: 600 });

			expect(() => budget.checkBudget()).toThrow(TokenBudgetExhaustedError);
		});

		it("includes budget and usage in error", () => {
			const budget = new TokenBudget(1000);
			budget.record({ inputTokens: 600, outputTokens: 600 });

			try {
				budget.checkBudget();
				expect.unreachable("should have thrown");
			} catch (err) {
				expect(err).toBeInstanceOf(TokenBudgetExhaustedError);
				const e = err as TokenBudgetExhaustedError;
				expect(e.budgetTokens).toBe(1000);
				expect(e.usedTokens).toBe(1200);
			}
		});

		it("does not throw when maxTokens is 0 (unlimited)", () => {
			const budget = new TokenBudget(0);
			budget.record({ inputTokens: 999999, outputTokens: 999999 });
			expect(() => budget.checkBudget()).not.toThrow();
		});
	});
});
