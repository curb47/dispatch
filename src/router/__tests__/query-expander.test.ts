import { describe, expect, it } from 'bun:test';
import { QueryExpander } from '../query-expander';
import type {
  Provider,
  Message,
  ToolDefinition,
  ChatResponse,
  CompletionParams,
  StreamEvent,
} from '../../providers/types';

function createMockProvider(responseText: string): Provider {
  return {
    async chat(_messages: Message[], _tools: ToolDefinition[]): Promise<ChatResponse> {
      return { text: responseText, toolCalls: [] };
    },
    async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
      yield { type: 'done' };
    },
  };
}

describe('QueryExpander', () => {
  it('returns an ExpandedQuery with originalQuery preserved', async () => {
    const provider = createMockProvider('compliance checking\nfire safety validation');
    const expander = new QueryExpander(provider);

    const result = await expander.expand('Check fire safety compliance');

    expect(result.originalQuery).toBe('Check fire safety compliance');
    expect(result.expandedText).toBe('compliance checking\nfire safety validation');
  });

  it('passes the query to the provider as a user message', async () => {
    let capturedMessages: Message[] = [];
    const provider: Provider = {
      async chat(messages: Message[], _tools: ToolDefinition[]): Promise<ChatResponse> {
        capturedMessages = messages;
        return { text: 'expanded query text', toolCalls: [] };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const expander = new QueryExpander(provider);
    await expander.expand('Generate a report');

    const userMsg = capturedMessages.find((m) => m.role === 'user');
    expect(userMsg).toBeDefined();
    expect(userMsg!.content).toContain('Generate a report');
  });

  it('does not use tools (pure text expansion)', async () => {
    let capturedTools: ToolDefinition[] = [];
    const provider: Provider = {
      async chat(_messages: Message[], tools: ToolDefinition[]): Promise<ChatResponse> {
        capturedTools = tools;
        return { text: 'expanded', toolCalls: [] };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const expander = new QueryExpander(provider);
    await expander.expand('test query');

    expect(capturedTools).toEqual([]);
  });

  it('falls back to original query when provider returns null text', async () => {
    const provider = createMockProvider(null as unknown as string);
    // Override to return null text
    provider.chat = async () => ({ text: null, toolCalls: [] });

    const expander = new QueryExpander(provider);
    const result = await expander.expand('original query');

    expect(result.originalQuery).toBe('original query');
    expect(result.expandedText).toBe('original query');
  });
});
