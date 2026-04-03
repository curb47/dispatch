import { describe, expect, it, mock } from "bun:test";

// Capture what gets inserted
let lastInsertedValues: Record<string, unknown> | null = null;

mock.module("../../db/client", () => ({
	db: {
		insert: () => ({
			values: (vals: Record<string, unknown>) => {
				lastInsertedValues = vals;
				return { catch: () => {} };
			},
		}),
	},
}));

// Import after mock is set up
const { recordExecutionMetrics } = await import("../metrics-collector");

const baseCtx = {
	tenantId: "tenant-1",
	executionId: "exec-1",
	definitionId: "def-1",
	definitionName: "test-agent",
	providerId: "openai",
	model: "gpt-4o",
	startedAt: new Date(Date.now() - 5000),
};

describe("recordExecutionMetrics", () => {
	it("writes a metrics row on successful execution", async () => {
		lastInsertedValues = null;

		await recordExecutionMetrics(baseCtx, {
			status: "completed",
			stopReason: "end_turn",
			inputTokens: 500,
			outputTokens: 100,
			iterationCount: 2,
			toolCallCount: 1,
		});

		expect(lastInsertedValues).not.toBeNull();
		expect(lastInsertedValues!.tenantId).toBe("tenant-1");
		expect(lastInsertedValues!.executionType).toBe("agent");
		expect(lastInsertedValues!.definitionName).toBe("test-agent");
		expect(lastInsertedValues!.totalInputTokens).toBe(500);
		expect(lastInsertedValues!.totalOutputTokens).toBe(100);
		expect(lastInsertedValues!.totalTokens).toBe(600);
		expect(lastInsertedValues!.status).toBe("completed");
		expect(lastInsertedValues!.stopReason).toBe("end_turn");
		expect(lastInsertedValues!.errorCategory).toBeNull();
		expect(lastInsertedValues!.iterationCount).toBe(2);
		expect(lastInsertedValues!.toolCallCount).toBe(1);
	});

	it("sets errorCategory for failure stop reasons", async () => {
		lastInsertedValues = null;

		await recordExecutionMetrics(baseCtx, {
			status: "failed",
			stopReason: "provider_error",
			inputTokens: 200,
			outputTokens: 0,
			iterationCount: 1,
			toolCallCount: 0,
			errorMessage: "Rate limit exceeded",
		});

		expect(lastInsertedValues!.errorCategory).toBe("provider_error");
		expect(lastInsertedValues!.errorMessage).toBe("Rate limit exceeded");
		expect(lastInsertedValues!.stopReason).toBe("provider_error");
	});

	it("sets errorCategory for timeout", async () => {
		lastInsertedValues = null;

		await recordExecutionMetrics(baseCtx, {
			status: "timed_out",
			stopReason: "timeout",
			inputTokens: 1000,
			outputTokens: 50,
			iterationCount: 3,
			toolCallCount: 2,
		});

		expect(lastInsertedValues!.errorCategory).toBe("timeout");
	});

	it("sets null errorCategory for budget_wrap_up (successful)", async () => {
		lastInsertedValues = null;

		await recordExecutionMetrics(baseCtx, {
			status: "completed",
			stopReason: "budget_wrap_up",
			inputTokens: 900,
			outputTokens: 50,
			iterationCount: 4,
			toolCallCount: 3,
		});

		expect(lastInsertedValues!.errorCategory).toBeNull();
	});

	it("calculates durationMs from startedAt", async () => {
		lastInsertedValues = null;

		const ctx = { ...baseCtx, startedAt: new Date(Date.now() - 3000) };

		await recordExecutionMetrics(ctx, {
			status: "completed",
			stopReason: "end_turn",
			inputTokens: 100,
			outputTokens: 50,
			iterationCount: 1,
			toolCallCount: 0,
		});

		const durationMs = lastInsertedValues!.durationMs as number;
		expect(durationMs).toBeGreaterThanOrEqual(2900);
		expect(durationMs).toBeLessThan(5000);
	});

	it("includes provider and model metadata", async () => {
		lastInsertedValues = null;

		await recordExecutionMetrics(baseCtx, {
			status: "completed",
			stopReason: "end_turn",
			inputTokens: 100,
			outputTokens: 50,
			iterationCount: 1,
			toolCallCount: 0,
		});

		expect(lastInsertedValues!.providerId).toBe("openai");
		expect(lastInsertedValues!.model).toBe("gpt-4o");
	});
});
