import { describe, expect, it } from "bun:test";
import { classifyError, stopReasonToStatus } from "../stop-reasons";
import {
	ExecutionTimeoutError,
	TokenBudgetExhaustedError,
	ToolValidationError,
	ToolPermissionDeniedError,
} from "../../shared/errors";

describe("classifyError", () => {
	it("classifies ExecutionTimeoutError as timeout", () => {
		expect(classifyError(new ExecutionTimeoutError(30000))).toBe("timeout");
	});

	it("classifies TokenBudgetExhaustedError as budget_exhausted", () => {
		expect(classifyError(new TokenBudgetExhaustedError(1000, 1200))).toBe("budget_exhausted");
	});

	it("classifies ToolValidationError as tool_error", () => {
		expect(classifyError(new ToolValidationError("t", ["bad"]))).toBe("tool_error");
	});

	it("classifies ToolPermissionDeniedError as tool_error", () => {
		expect(classifyError(new ToolPermissionDeniedError("t", ["x"], []))).toBe("tool_error");
	});

	it("classifies generic errors as provider_error", () => {
		expect(classifyError(new Error("API rate limit"))).toBe("provider_error");
	});

	it("classifies null/undefined as provider_error", () => {
		expect(classifyError(null)).toBe("provider_error");
		expect(classifyError(undefined)).toBe("provider_error");
	});
});

describe("stopReasonToStatus", () => {
	it("maps end_turn to completed", () => {
		expect(stopReasonToStatus("end_turn")).toBe("completed");
	});

	it("maps budget_wrap_up to completed", () => {
		expect(stopReasonToStatus("budget_wrap_up")).toBe("completed");
	});

	it("maps max_iterations to completed", () => {
		expect(stopReasonToStatus("max_iterations")).toBe("completed");
	});

	it("maps timeout to timed_out", () => {
		expect(stopReasonToStatus("timeout")).toBe("timed_out");
	});

	it("maps budget_exhausted to budget_exhausted", () => {
		expect(stopReasonToStatus("budget_exhausted")).toBe("budget_exhausted");
	});

	it("maps cancelled to cancelled", () => {
		expect(stopReasonToStatus("cancelled")).toBe("cancelled");
	});

	it("maps provider_error to failed", () => {
		expect(stopReasonToStatus("provider_error")).toBe("failed");
	});

	it("maps tool_error to failed", () => {
		expect(stopReasonToStatus("tool_error")).toBe("failed");
	});
});
