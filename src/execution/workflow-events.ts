/**
 * Client-facing workflow execution events.
 *
 * Wraps AgentEvent inside step_agent_event so the client knows
 * which step each text_delta / tool_call belongs to.
 */

import type { AgentEvent } from './agent-events';

export type WorkflowEvent =
  | { type: 'workflow_started'; executionId: string }
  | { type: 'step_started'; stepId: string; stepName: string; agentName: string }
  | { type: 'step_agent_event'; stepId: string; event: AgentEvent }
  | { type: 'step_completed'; stepId: string; output: string }
  | { type: 'step_failed'; stepId: string; error: string }
  | { type: 'step_approval_requested'; stepId: string; stepName: string; prompt: string; priorOutput: string }
  | { type: 'workflow_paused'; executionId: string; pendingStepId: string }
  | { type: 'workflow_completed'; executionId: string }
  | { type: 'workflow_failed'; executionId: string; error: string };
