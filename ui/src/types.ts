export type { ModelOverride } from './model-catalog';

export type Agent = {
  id: string;
  name: string;
  description: string;
  providerId: string;
  model: string;
  status: string;
};

export type Workflow = {
  id: string;
  name: string;
  description: string;
  status: string;
};

export type AgentEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; arguments: Record<string, unknown> }
  | { type: 'tool_result'; id: string; content: string }
  | { type: 'done'; executionId: string; output: string }
  | { type: 'error'; error: string }
  | { type: 'routing_decision'; agentId?: string; agentName?: string; workflowId?: string; workflowName?: string; reasoning: string };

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

export type StreamEvent = AgentEvent | WorkflowEvent;

export type HistoryMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export type ToolCallInfo = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result?: string;
};

export type RoutingInfo = {
  agentId?: string;
  agentName?: string;
  workflowId?: string;
  workflowName?: string;
  reasoning: string;
};

export type WorkflowStepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'waiting_for_approval';

export type WorkflowStepInfo = {
  id: string;
  name: string;
  agentName: string;
  status: WorkflowStepStatus;
  content: string;
  toolCalls: ToolCallInfo[];
  error?: string;
};

export type ApprovalInfo = {
  stepId: string;
  prompt: string;
  priorOutput: string;
};

export type WorkflowInfo = {
  executionId?: string;
  steps: WorkflowStepInfo[];
  status: 'running' | 'completed' | 'failed' | 'paused';
  approval?: ApprovalInfo;
};

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; toolCallId: string };

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls: ToolCallInfo[];
  contentBlocks: ContentBlock[];
  isStreaming: boolean;
  timestamp: Date;
  routingInfo?: RoutingInfo;
  workflow?: WorkflowInfo;
};

export type ChatAction =
  | { type: 'add_user_message'; content: string }
  | { type: 'start_assistant_message' }
  | { type: 'append_text'; text: string }
  | { type: 'add_tool_call'; id: string; name: string; arguments: Record<string, unknown> }
  | { type: 'set_tool_result'; id: string; content: string }
  | { type: 'finish_streaming' }
  | { type: 'set_error'; error: string }
  | { type: 'set_routing_info'; agentId?: string; agentName?: string; workflowId?: string; workflowName?: string; reasoning: string }
  | { type: 'clear_messages' }
  | { type: 'workflow_started'; executionId: string }
  | { type: 'step_started'; stepId: string; stepName: string; agentName: string }
  | { type: 'step_append_text'; stepId: string; text: string }
  | { type: 'step_add_tool_call'; stepId: string; id: string; name: string; arguments: Record<string, unknown> }
  | { type: 'step_set_tool_result'; stepId: string; toolCallId: string; content: string }
  | { type: 'step_completed'; stepId: string; output: string }
  | { type: 'step_failed'; stepId: string; error: string }
  | { type: 'step_approval_requested'; stepId: string; stepName: string; prompt: string; priorOutput: string }
  | { type: 'workflow_paused'; executionId: string; pendingStepId: string }
  | { type: 'workflow_resumed' }
  | { type: 'workflow_completed' }
  | { type: 'workflow_failed'; error: string };
