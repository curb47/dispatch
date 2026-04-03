import type { ChatMessage, ChatAction, WorkflowStepInfo } from './types';

function updateLastAssistant(
  state: ChatMessage[],
  updater: (msg: ChatMessage) => ChatMessage,
): ChatMessage[] {
  if (state.length === 0) return state;
  const last = state[state.length - 1];
  if (last.role !== 'assistant') return state;
  return [...state.slice(0, -1), updater(last)];
}

function updateWorkflowStep(
  steps: WorkflowStepInfo[],
  stepId: string,
  updater: (step: WorkflowStepInfo) => WorkflowStepInfo,
): WorkflowStepInfo[] {
  return steps.map((s) => (s.id === stepId ? updater(s) : s));
}

export function chatReducer(state: ChatMessage[], action: ChatAction): ChatMessage[] {
  switch (action.type) {
    case 'add_user_message':
      return [
        ...state,
        {
          id: crypto.randomUUID(),
          role: 'user',
          content: action.content,
          toolCalls: [],
          contentBlocks: [],
          isStreaming: false,
          timestamp: new Date(),
        },
      ];

    case 'start_assistant_message':
      return [
        ...state,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: '',
          toolCalls: [],
          contentBlocks: [],
          isStreaming: true,
          timestamp: new Date(),
        },
      ];

    case 'append_text': {
      return updateLastAssistant(state, (msg) => {
        const blocks = [...msg.contentBlocks];
        const last = blocks[blocks.length - 1];
        if (last && last.type === 'text') {
          blocks[blocks.length - 1] = { type: 'text', text: last.text + action.text };
        } else {
          blocks.push({ type: 'text', text: action.text });
        }
        return { ...msg, content: msg.content + action.text, contentBlocks: blocks };
      });
    }

    case 'add_tool_call':
      return updateLastAssistant(state, (msg) => ({
        ...msg,
        toolCalls: [
          ...msg.toolCalls,
          { id: action.id, name: action.name, arguments: action.arguments },
        ],
        contentBlocks: [
          ...msg.contentBlocks,
          { type: 'tool_call', toolCallId: action.id },
        ],
      }));

    case 'set_tool_result':
      return updateLastAssistant(state, (msg) => ({
        ...msg,
        toolCalls: msg.toolCalls.map((tc) =>
          tc.id === action.id ? { ...tc, result: action.content } : tc,
        ),
      }));

    case 'finish_streaming':
      return updateLastAssistant(state, (msg) => ({
        ...msg,
        isStreaming: false,
      }));

    case 'set_error':
      return updateLastAssistant(state, (msg) => ({
        ...msg,
        content: msg.content || `Error: ${action.error}`,
        isStreaming: false,
      }));

    case 'set_routing_info':
      return updateLastAssistant(state, (msg) => ({
        ...msg,
        routingInfo: {
          agentId: action.agentId,
          agentName: action.agentName,
          workflowId: action.workflowId,
          workflowName: action.workflowName,
          reasoning: action.reasoning,
        },
      }));

    case 'clear_messages':
      return [];

    // --- Workflow actions ---

    case 'workflow_started':
      return updateLastAssistant(state, (msg) => ({
        ...msg,
        workflow: {
          executionId: action.executionId,
          steps: [],
          status: 'running',
        },
      }));

    case 'step_started':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        const newStep: WorkflowStepInfo = {
          id: action.stepId,
          name: action.stepName,
          agentName: action.agentName,
          status: 'running',
          content: '',
          toolCalls: [],
        };
        return {
          ...msg,
          workflow: {
            ...msg.workflow,
            steps: [...msg.workflow.steps, newStep],
          },
        };
      });

    case 'step_append_text':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          workflow: {
            ...msg.workflow,
            steps: updateWorkflowStep(msg.workflow.steps, action.stepId, (s) => ({
              ...s,
              content: s.content + action.text,
            })),
          },
        };
      });

    case 'step_add_tool_call':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          workflow: {
            ...msg.workflow,
            steps: updateWorkflowStep(msg.workflow.steps, action.stepId, (s) => ({
              ...s,
              toolCalls: [
                ...s.toolCalls,
                { id: action.id, name: action.name, arguments: action.arguments },
              ],
            })),
          },
        };
      });

    case 'step_set_tool_result':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          workflow: {
            ...msg.workflow,
            steps: updateWorkflowStep(msg.workflow.steps, action.stepId, (s) => ({
              ...s,
              toolCalls: s.toolCalls.map((tc) =>
                tc.id === action.toolCallId ? { ...tc, result: action.content } : tc,
              ),
            })),
          },
        };
      });

    case 'step_completed':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          workflow: {
            ...msg.workflow,
            steps: updateWorkflowStep(msg.workflow.steps, action.stepId, (s) => ({
              ...s,
              status: 'completed',
              content: action.output || s.content,
            })),
          },
        };
      });

    case 'step_failed':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          workflow: {
            ...msg.workflow,
            steps: updateWorkflowStep(msg.workflow.steps, action.stepId, (s) => ({
              ...s,
              status: 'failed',
              error: action.error,
            })),
          },
        };
      });

    case 'step_approval_requested':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        const approvalStep: WorkflowStepInfo = {
          id: action.stepId,
          name: action.stepName,
          agentName: '',
          status: 'waiting_for_approval',
          content: '',
          toolCalls: [],
        };
        return {
          ...msg,
          workflow: {
            ...msg.workflow,
            steps: [...msg.workflow.steps, approvalStep],
            approval: {
              stepId: action.stepId,
              prompt: action.prompt,
              priorOutput: action.priorOutput,
            },
          },
        };
      });

    case 'workflow_paused':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          isStreaming: false,
          workflow: { ...msg.workflow, status: 'paused' },
        };
      });

    case 'workflow_resumed':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          isStreaming: true,
          workflow: {
            ...msg.workflow,
            status: 'running',
            approval: undefined,
          },
        };
      });

    case 'workflow_completed':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          isStreaming: false,
          workflow: { ...msg.workflow, status: 'completed' },
        };
      });

    case 'workflow_failed':
      return updateLastAssistant(state, (msg) => {
        if (!msg.workflow) return msg;
        return {
          ...msg,
          isStreaming: false,
          workflow: { ...msg.workflow, status: 'failed' },
        };
      });
  }
}
