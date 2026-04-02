import type { EmbeddingProvider, EmbeddingResponse } from './embedding-types';

const DEFAULT_MODEL = 'nomic-embed-text';
const DEFAULT_DIMENSIONS = 768;
const DEFAULT_BASE_URL = 'http://localhost:11434';

/**
 * Ollama embedding provider.
 *
 * Calls the Ollama /api/embed endpoint for local embedding generation.
 * Implements the EmbeddingProvider interface so the rest of the system
 * never imports Ollama types directly.
 */
export class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly dimensions: number;
  private baseUrl: string;
  private model: string;

  constructor(
    baseUrl = DEFAULT_BASE_URL,
    model = DEFAULT_MODEL,
    dimensions = DEFAULT_DIMENSIONS,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.model = model;
    this.dimensions = dimensions;
  }

  async embed(input: string | string[]): Promise<EmbeddingResponse> {
    const normalizedInput = Array.isArray(input) ? input : [input];

    const response = await fetch(`${this.baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        input: normalizedInput,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Ollama embed failed (${response.status}): ${body}`);
    }

    const data = (await response.json()) as {
      model: string;
      embeddings: number[][];
    };

    return {
      embeddings: data.embeddings.map((embedding, index) => ({
        embedding,
        index,
      })),
      model: data.model,
      usage: {
        promptTokens: 0,
        totalTokens: 0,
      },
    };
  }
}
