/**
 * Structured stop reason taxonomy.
 *
 * Every way an agent execution can end has a named reason.
 * Used for observability, error categorization, metrics,
 * and client-facing messaging.
 */

/** Reasons an agent execution can stop. */
export type StopReason =
	| "end_turn"          // Model finished naturally (no tool calls)
	| "max_iterations"    // Hit the configured iteration limit
	| "budget_wrap_up"    // Concluded gracefully at budget threshold
	| "budget_exhausted"  // Hard budget limit reached
	| "timeout"           // Exceeded configured timeoutMs
	| "provider_error"    // LLM API returned an error
	| "tool_error"        // A tool execution failed fatally
	| "cancelled";        // User or system cancelled

/** Map error types to stop reasons for the catch path. */
export function classifyError(err: unknown): StopReason {
	if (!err || !(err instanceof Error)) return "provider_error";

	switch (err.name) {
		case "ExecutionTimeoutError":
			return "timeout";
		case "TokenBudgetExhaustedError":
			return "budget_exhausted";
		case "ToolValidationError":
		case "ToolPermissionDeniedError":
			return "tool_error";
		default:
			return "provider_error";
	}
}

/** Map stop reasons to execution status strings for the DB. */
export function stopReasonToStatus(reason: StopReason): string {
	switch (reason) {
		case "end_turn":
		case "budget_wrap_up":
			return "completed";
		case "max_iterations":
			return "completed";
		case "timeout":
			return "timed_out";
		case "budget_exhausted":
			return "budget_exhausted";
		case "cancelled":
			return "cancelled";
		case "provider_error":
		case "tool_error":
			return "failed";
	}
}
