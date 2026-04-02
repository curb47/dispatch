import { describe, expect, it } from 'bun:test';
import { Router } from '../router';
import type { Provider, Message, ToolDefinition, ChatResponse, CompletionParams, StreamEvent } from '../../providers/types';
import type { AvailableResources, RoutingDecision } from '../types';

// --- Mock Provider ---
// Returns pre-configured tool calls to simulate LLM routing decisions.

function createMockProvider(toolCallToReturn: { name: string; arguments: Record<string, unknown> }): Provider {
  return {
    async chat(_messages: Message[], _tools: ToolDefinition[]): Promise<ChatResponse> {
      return {
        text: null,
        toolCalls: [{
          id: 'call_mock_1',
          name: toolCallToReturn.name,
          arguments: toolCallToReturn.arguments,
        }],
      };
    },
    async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
      yield { type: 'done' };
    },
  };
}

// --- Test Data ---

const testResources: AvailableResources = {
  agents: [
    {
      id: 'agent-compliance',
      name: 'compliance-checker',
      description: 'Reviews construction drawings against building codes',
      capabilities: ['compliance', 'building-codes'],
    },
    {
      id: 'agent-reports',
      name: 'report-generator',
      description: 'Generates formatted reports from structured data',
      capabilities: ['reporting', 'documents'],
    },
  ],
  workflows: [
    {
      id: 'wf-full-review',
      name: 'full-plan-review',
      description: 'End-to-end construction plan review with compliance check and report generation',
    },
  ],
  skills: [
    {
      id: 'skill-codes',
      name: 'building-codes-2024',
      description: 'Current building code requirements',
      tags: ['compliance', 'codes'],
    },
  ],
};

// --- Tests ---

describe('Router', () => {
  it('returns an agent decision when LLM selects an agent', async () => {
    const provider = createMockProvider({
      name: 'select_agent',
      arguments: {
        agentId: 'agent-compliance',
        reasoning: 'The query is about building code compliance',
        suggestedInput: 'Check fire safety requirements for this building plan',
      },
    });

    const router = new Router(provider, 'mock-model');
    const decision = await router.route('Check fire safety compliance', testResources);

    expect(decision.type).toBe('agent');
    if (decision.type === 'agent') {
      expect(decision.agentId).toBe('agent-compliance');
      expect(decision.reasoning).toContain('compliance');
    }
  });

  it('returns a workflow decision when LLM selects a workflow', async () => {
    const provider = createMockProvider({
      name: 'select_workflow',
      arguments: {
        workflowId: 'wf-full-review',
        reasoning: 'This requires a full plan review workflow',
      },
    });

    const router = new Router(provider, 'mock-model');
    const decision = await router.route('Run a complete plan review', testResources);

    expect(decision.type).toBe('workflow');
    if (decision.type === 'workflow') {
      expect(decision.workflowId).toBe('wf-full-review');
      expect(decision.reasoning).toBeTruthy();
    }
  });

  it('returns no_match when LLM finds nothing suitable', async () => {
    const provider = createMockProvider({
      name: 'no_match',
      arguments: {
        reasoning: 'No available agents handle translation',
        suggestedCapabilities: ['translation', 'language'],
      },
    });

    const router = new Router(provider, 'mock-model');
    const decision = await router.route('Translate this to French', testResources);

    expect(decision.type).toBe('no_match');
    if (decision.type === 'no_match') {
      expect(decision.reasoning).toContain('translation');
      expect(decision.suggestedCapabilities).toContain('translation');
    }
  });

  it('includes reasoning in every decision type', async () => {
    const provider = createMockProvider({
      name: 'select_agent',
      arguments: {
        agentId: 'agent-reports',
        reasoning: 'Report generation matches the query',
      },
    });

    const router = new Router(provider, 'mock-model');
    const decision = await router.route('Generate a report', testResources);

    expect(decision.reasoning).toBeTruthy();
    expect(typeof decision.reasoning).toBe('string');
    expect(decision.reasoning.length).toBeGreaterThan(0);
  });

  it('handles empty available resources gracefully', async () => {
    const provider = createMockProvider({
      name: 'no_match',
      arguments: {
        reasoning: 'No agents or workflows available',
        suggestedCapabilities: ['general'],
      },
    });

    const router = new Router(provider, 'mock-model');
    const emptyResources: AvailableResources = { agents: [], workflows: [], skills: [] };
    const decision = await router.route('Do something', emptyResources);

    expect(decision.type).toBe('no_match');
  });
});
