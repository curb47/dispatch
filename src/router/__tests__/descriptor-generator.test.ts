import { describe, expect, it } from 'bun:test';
import { DescriptorGenerator } from '../descriptor-generator';
import type { DescriptorInput } from '../descriptor-generator';
import type {
  Provider,
  Message,
  ToolDefinition,
  ChatResponse,
  CompletionParams,
  StreamEvent,
} from '../../providers/types';
import type { EmbeddingProvider, EmbeddingResponse } from '../../providers/embedding-types';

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

function createMockEmbeddingProvider(): EmbeddingProvider {
  return {
    dimensions: 1536,
    async embed(_input: string | string[]): Promise<EmbeddingResponse> {
      return {
        embeddings: [{ embedding: new Array(1536).fill(0.01), index: 0 }],
        model: 'text-embedding-3-small',
        usage: { promptTokens: 50, totalTokens: 50 },
      };
    },
  };
}

const testInput: DescriptorInput = {
  resourceKind: 'agent',
  resourceId: 'agent-1',
  tenantId: 'tenant-1',
  name: 'compliance-checker',
  description: 'Reviews building plans for code compliance',
  capabilities: ['compliance', 'building-codes'],
};

describe('DescriptorGenerator', () => {
  it('passes resource metadata to LLM as user message', async () => {
    let capturedMessages: Message[] = [];
    const provider: Provider = {
      async chat(messages: Message[], _tools: ToolDefinition[]): Promise<ChatResponse> {
        capturedMessages = messages;
        return { text: 'compliance checking\nbuilding code validation', toolCalls: [] };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const generator = new DescriptorGenerator(
      provider,
      createMockEmbeddingProvider(),
      null as unknown as Parameters<typeof DescriptorGenerator.prototype.generate>[0] extends never ? never : any,
    );

    // Will throw on DB upsert, but we can verify the LLM was called correctly
    try {
      await generator.generate(testInput);
    } catch {
      // Expected — db is null
    }

    const userMessages = capturedMessages.filter((m) => m.role === 'user');
    const userMsg = userMessages[userMessages.length - 1];
    expect(userMsg).toBeDefined();
    expect((userMsg as { role: 'user'; content: string }).content).toContain('compliance-checker');
    expect((userMsg as { role: 'user'; content: string }).content).toContain('compliance');
    expect((userMsg as { role: 'user'; content: string }).content).toContain('building-codes');
  });

  it('embeds the generated descriptor text', async () => {
    let embeddedText: string | string[] | undefined;
    const embeddingProvider: EmbeddingProvider = {
      dimensions: 1536,
      async embed(input: string | string[]): Promise<EmbeddingResponse> {
        embeddedText = input;
        return {
          embeddings: [{ embedding: new Array(1536).fill(0.01), index: 0 }],
          model: 'text-embedding-3-small',
          usage: { promptTokens: 50, totalTokens: 50 },
        };
      },
    };

    const generator = new DescriptorGenerator(
      createMockProvider('generated descriptor text'),
      embeddingProvider,
      null as unknown as any,
    );

    try {
      await generator.generate(testInput);
    } catch {
      // Expected — db is null
    }

    expect(embeddedText).toBe('generated descriptor text');
  });

  it('does not use tools (pure text generation)', async () => {
    let capturedTools: ToolDefinition[] = [];
    const provider: Provider = {
      async chat(_messages: Message[], tools: ToolDefinition[]): Promise<ChatResponse> {
        capturedTools = tools;
        return { text: 'descriptor text', toolCalls: [] };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const generator = new DescriptorGenerator(
      provider,
      createMockEmbeddingProvider(),
      null as unknown as any,
    );

    try {
      await generator.generate({
        resourceKind: 'skill',
        resourceId: 'skill-1',
        tenantId: 'tenant-1',
        name: 'test-skill',
        description: 'test',
        tags: ['test'],
      });
    } catch {
      // Expected — db is null
    }

    expect(capturedTools).toEqual([]);
  });

  it('includes system prompt, capabilities, and tags in the resource description', async () => {
    let capturedMessages: Message[] = [];
    const provider: Provider = {
      async chat(messages: Message[], _tools: ToolDefinition[]): Promise<ChatResponse> {
        capturedMessages = messages;
        return { text: 'descriptor', toolCalls: [] };
      },
      async *stream(_params: CompletionParams): AsyncIterable<StreamEvent> {
        yield { type: 'done' };
      },
    };

    const generator = new DescriptorGenerator(
      provider,
      createMockEmbeddingProvider(),
      null as unknown as any,
    );

    try {
      await generator.generate({
        resourceKind: 'agent',
        resourceId: 'agent-2',
        tenantId: 'tenant-1',
        name: 'report-gen',
        description: 'Generates reports',
        capabilities: ['reporting'],
        systemPrompt: 'You are a report generator.',
      });
    } catch {
      // Expected
    }

    const userMessages = capturedMessages.filter((m) => m.role === 'user');
    const lastUserMsg = userMessages[userMessages.length - 1];
    const content = (lastUserMsg as { role: 'user'; content: string }).content;
    expect(content).toContain('report-gen');
    expect(content).toContain('reporting');
    expect(content).toContain('You are a report generator');
  });
});
