/**
 * Client-facing agent execution events.
 *
 * These are the high-level events sent via SSE during streaming execution.
 * Distinct from StreamEvent (low-level provider contract) — AgentEvent
 * includes tool execution events the provider knows nothing about.
 */

export type AgentEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; arguments: Record<string, unknown> }
  | { type: 'tool_result'; id: string; content: string }
  | { type: 'budget_update'; inputTokens: number; outputTokens: number }
  | { type: 'done'; executionId: string; output: string }
  | { type: 'error'; error: string }
  | { type: 'routing_decision'; agentId?: string; agentName?: string; workflowId?: string; workflowName?: string; reasoning: string };
