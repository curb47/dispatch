import OpenAI from 'openai';
import type { EmbeddingProvider, EmbeddingResponse } from './embedding-types';

const DEFAULT_MODEL = 'text-embedding-3-small';
const DEFAULT_DIMENSIONS = 1536;

/**
 * OpenAI embedding provider.
 *
 * Wraps the OpenAI SDK's embeddings.create() endpoint.
 * Implements the EmbeddingProvider interface so the rest of the system
 * never imports OpenAI types directly.
 */
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly dimensions: number;
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model = DEFAULT_MODEL, dimensions = DEFAULT_DIMENSIONS) {
    this.client = new OpenAI({ apiKey });
    this.model = model;
    this.dimensions = dimensions;
  }

  async embed(input: string | string[]): Promise<EmbeddingResponse> {
    const normalizedInput = Array.isArray(input) ? input : [input];

    const response = await this.client.embeddings.create({
      input: normalizedInput,
      model: this.model,
      dimensions: this.dimensions,
    });

    return {
      embeddings: response.data.map((item) => ({
        embedding: item.embedding,
        index: item.index,
      })),
      model: response.model,
      usage: {
        promptTokens: response.usage.prompt_tokens,
        totalTokens: response.usage.total_tokens,
      },
    };
  }
}
