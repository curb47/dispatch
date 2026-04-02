import { describe, expect, it } from 'bun:test';
import { VectorSearch } from '../vector-search';
import type { EmbeddingProvider, EmbeddingResponse } from '../../providers/embedding-types';

function createMockEmbeddingProvider(
  embedding: number[] = [0.1, 0.2, 0.3],
): EmbeddingProvider {
  return {
    dimensions: embedding.length,
    async embed(_input: string | string[]): Promise<EmbeddingResponse> {
      return {
        embeddings: [{ embedding, index: 0 }],
        model: 'mock-model',
        usage: { promptTokens: 10, totalTokens: 10 },
      };
    },
  };
}

describe('VectorSearch', () => {
  it('embeds the query text before searching', async () => {
    let embedCalled = false;
    let embeddedInput: string | string[] | undefined;
    const mockEmbedding: EmbeddingProvider = {
      dimensions: 3,
      async embed(input: string | string[]): Promise<EmbeddingResponse> {
        embedCalled = true;
        embeddedInput = input;
        return {
          embeddings: [{ embedding: [0.1, 0.2, 0.3], index: 0 }],
          model: 'mock-model',
          usage: { promptTokens: 10, totalTokens: 10 },
        };
      },
    };

    const search = new VectorSearch(mockEmbedding, null as unknown as any);

    // Will throw because db is null, but embed should be called first
    try {
      await search.search('tenant-1', 'compliance checking');
    } catch {
      // Expected — db is null
    }

    expect(embedCalled).toBe(true);
    expect(embeddedInput).toBe('compliance checking');
  });

  it('accepts RoutingPipelineConfig for topN and distanceThreshold', () => {
    // Type-level test: verify the search method accepts config
    const search = new VectorSearch(
      createMockEmbeddingProvider(),
      null as unknown as any,
    );

    // Should compile without error — the config parameter is typed
    const _promise = search.search('tenant-1', 'test', {
      topN: 5,
      distanceThreshold: 0.5,
    });

    // Suppress unhandled rejection from null db
    _promise.catch(() => {});
  });
});
