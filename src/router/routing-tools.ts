import type { ToolDefinition } from '../providers/types';
import type { RoutingDecision } from './types';

/** Tool definitions for LLM-based resource selection (used by both Router and Reranker). */
export const ROUTING_TOOLS: ToolDefinition[] = [
  {
    name: 'select_agent',
    description: 'Select an agent to handle the request.',
    parameters: {
      type: 'object',
      properties: {
        agentId: { type: 'string', description: 'The ID of the selected agent' },
        reasoning: { type: 'string', description: 'Why this agent is the best match' },
        suggestedInput: { type: 'string', description: 'Refined input for the agent' },
      },
      required: ['agentId', 'reasoning'],
    },
  },
  {
    name: 'select_workflow',
    description: 'Select a workflow to handle the request.',
    parameters: {
      type: 'object',
      properties: {
        workflowId: { type: 'string', description: 'The ID of the selected workflow' },
        reasoning: { type: 'string', description: 'Why this workflow is the best match' },
      },
      required: ['workflowId', 'reasoning'],
    },
  },
  {
    name: 'no_match',
    description: 'No suitable agent or workflow found.',
    parameters: {
      type: 'object',
      properties: {
        reasoning: { type: 'string', description: 'Why nothing matches' },
        suggestedCapabilities: {
          type: 'array',
          items: { type: 'string' },
          description: 'Capabilities that would be needed',
        },
      },
      required: ['reasoning', 'suggestedCapabilities'],
    },
  },
];

/**
 * Parse routing tool calls into a RoutingDecision.
 * Shared between the brute-force Router and the semantic Reranker.
 */
export function parseRoutingToolCall(
  toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>,
  callerName: string,
): RoutingDecision {
  const call = toolCalls[0];
  if (!call) {
    return {
      type: 'no_match',
      reasoning: `${callerName} did not return a tool call`,
      suggestedCapabilities: [],
    };
  }

  const args = call.arguments;

  switch (call.name) {
    case 'select_agent':
      return {
        type: 'agent',
        agentId: args.agentId as string,
        reasoning: args.reasoning as string,
        suggestedInput: args.suggestedInput as string | undefined,
      };
    case 'select_workflow':
      return {
        type: 'workflow',
        workflowId: args.workflowId as string,
        reasoning: args.reasoning as string,
      };
    case 'no_match':
      return {
        type: 'no_match',
        reasoning: args.reasoning as string,
        suggestedCapabilities: (args.suggestedCapabilities as string[]) ?? [],
      };
    default:
      return {
        type: 'no_match',
        reasoning: `Unknown tool call: ${call.name}`,
        suggestedCapabilities: [],
      };
  }
}
