import { describe, expect, it } from 'bun:test';
import { Reranker } from '../reranker';
import type {
  Provider,
  Message,
  ToolDefinition,
  ChatResponse,
  CompletionParams,
  StreamEvent,
} from '../../providers/types';
import type { SearchCandidate } from '../pipeline-types';

function createMockProvider(toolCallToReturn: {
  name: string;
  arguments: Record<string, unknown>;
}): Provider {
  return {
    async chat(
      _messages: Message[],
      _tools: ToolDefinition[],
    ): Promise<ChatResponse> {
      return {
        text: null,
        toolCalls: [
          {
            id: 'call_mock_1',
            name: toolCallToReturn.name,
            arguments: toolCallToReturn.arguments,
          },
        ],
      };
    },
    async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
      yield { type: 'done' };
    },
  };
}

const testCandidates: SearchCandidate[] = [
  {
    resourceKind: 'agent',
    resourceId: 'agent-compliance',
    descriptorText: 'building code compliance, fire safety validation',
    distance: 0.15,
    name: 'compliance-checker',
    description: 'Reviews construction drawings against building codes',
    capabilities: ['compliance', 'building-codes'],
  },
  {
    resourceKind: 'workflow',
    resourceId: 'wf-full-review',
    descriptorText: 'end-to-end plan review, compliance and reporting',
    distance: 0.32,
    name: 'full-plan-review',
    description: 'End-to-end construction plan review',
  },
];

describe('Reranker', () => {
  it('returns agent decision when LLM selects an agent', async () => {
    const provider = createMockProvider({
      name: 'select_agent',
      arguments: {
        agentId: 'agent-compliance',
        reasoning: 'Best match for compliance',
      },
    });

    const reranker = new Reranker(provider);
    const decision = await reranker.rerank('Check fire codes', testCandidates);

    expect(decision.type).toBe('agent');
    if (decision.type === 'agent') {
      expect(decision.agentId).toBe('agent-compliance');
      expect(decision.reasoning).toBe('Best match for compliance');
    }
  });

  it('returns workflow decision when LLM selects a workflow', async () => {
    const provider = createMockProvider({
      name: 'select_workflow',
      arguments: {
        workflowId: 'wf-full-review',
        reasoning: 'Full review matches',
      },
    });

    const reranker = new Reranker(provider);
    const decision = await reranker.rerank('Run full review', testCandidates);

    expect(decision.type).toBe('workflow');
    if (decision.type === 'workflow') {
      expect(decision.workflowId).toBe('wf-full-review');
    }
  });

  it('returns no_match when LLM finds nothing suitable', async () => {
    const provider = createMockProvider({
      name: 'no_match',
      arguments: {
        reasoning: 'None of the candidates match',
        suggestedCapabilities: ['translation'],
      },
    });

    const reranker = new Reranker(provider);
    const decision = await reranker.rerank('Translate to French', testCandidates);

    expect(decision.type).toBe('no_match');
    if (decision.type === 'no_match') {
      expect(decision.suggestedCapabilities).toContain('translation');
    }
  });

  it('returns no_match immediately when candidates array is empty', async () => {
    let providerCalled = false;
    const provider: Provider = {
      async chat(
        _messages: Message[],
        _tools: ToolDefinition[],
      ): Promise<ChatResponse> {
        providerCalled = true;
        return { text: null, toolCalls: [] };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const reranker = new Reranker(provider);
    const decision = await reranker.rerank('anything', []);

    expect(decision.type).toBe('no_match');
    expect(providerCalled).toBe(false);
  });

  it('includes candidate details in the prompt sent to LLM', async () => {
    let capturedMessages: Message[] = [];
    const provider: Provider = {
      async chat(
        messages: Message[],
        _tools: ToolDefinition[],
      ): Promise<ChatResponse> {
        capturedMessages = messages;
        return {
          text: null,
          toolCalls: [
            {
              id: 'call_1',
              name: 'select_agent',
              arguments: { agentId: 'agent-compliance', reasoning: 'test' },
            },
          ],
        };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const reranker = new Reranker(provider);
    await reranker.rerank('Check compliance', testCandidates);

    const userMsg = capturedMessages.find((m) => m.role === 'user');
    expect(userMsg).toBeDefined();
    expect((userMsg as { role: 'user'; content: string }).content).toContain(
      'compliance-checker',
    );
    expect((userMsg as { role: 'user'; content: string }).content).toContain(
      'full-plan-review',
    );
  });

  it('provides tool definitions for select_agent, select_workflow, and no_match', async () => {
    let capturedTools: ToolDefinition[] = [];
    const provider: Provider = {
      async chat(
        _messages: Message[],
        tools: ToolDefinition[],
      ): Promise<ChatResponse> {
        capturedTools = tools;
        return {
          text: null,
          toolCalls: [
            {
              id: 'call_1',
              name: 'select_agent',
              arguments: { agentId: 'agent-compliance', reasoning: 'test' },
            },
          ],
        };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const reranker = new Reranker(provider);
    await reranker.rerank('test', testCandidates);

    const toolNames = capturedTools.map((t) => t.name);
    expect(toolNames).toContain('select_agent');
    expect(toolNames).toContain('select_workflow');
    expect(toolNames).toContain('no_match');
  });
});
