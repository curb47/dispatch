/**
 * Execution metrics collector.
 *
 * Accumulates metrics during an agent execution and writes a single
 * pre-aggregated row to execution_metrics when the execution completes.
 * Designed to be called from the executor's completion and error paths.
 */

import { db } from "../db/client";
import { executionMetrics } from "../db/schema";
import type { StopReason } from "./stop-reasons";

export interface MetricsContext {
	tenantId: string;
	executionId: string;
	definitionId: string;
	definitionName: string;
	providerId: string;
	model: string;
	startedAt: Date;
}

/**
 * Map a StopReason to an error category for the metrics table.
 * Returns null for successful outcomes.
 */
function stopReasonToErrorCategory(
	reason: StopReason,
): string | null {
	switch (reason) {
		case "end_turn":
		case "budget_wrap_up":
			return null;
		case "max_iterations":
			return "max_iterations";
		case "budget_exhausted":
			return "budget_exhausted";
		case "timeout":
			return "timeout";
		case "provider_error":
			return "provider_error";
		case "tool_error":
			return "tool_error";
		case "cancelled":
			return "cancelled";
	}
}

/** Write a metrics row for a completed or failed execution. */
export async function recordExecutionMetrics(
	ctx: MetricsContext,
	result: {
		status: string;
		stopReason: StopReason;
		inputTokens: number;
		outputTokens: number;
		iterationCount: number;
		toolCallCount: number;
		errorMessage?: string;
	},
): Promise<void> {
	const durationMs = Date.now() - ctx.startedAt.getTime();

	await db
		.insert(executionMetrics)
		.values({
			tenantId: ctx.tenantId,
			executionType: "agent",
			executionId: ctx.executionId,
			definitionId: ctx.definitionId,
			definitionName: ctx.definitionName,
			totalInputTokens: result.inputTokens,
			totalOutputTokens: result.outputTokens,
			totalTokens: result.inputTokens + result.outputTokens,
			status: result.status,
			stopReason: result.stopReason,
			errorCategory: stopReasonToErrorCategory(result.stopReason),
			errorMessage: result.errorMessage ?? null,
			durationMs,
			iterationCount: result.iterationCount,
			toolCallCount: result.toolCallCount,
			providerId: ctx.providerId,
			model: ctx.model,
		})
		.catch(() => {
			// Metrics collection must never fail the execution
		});
}
