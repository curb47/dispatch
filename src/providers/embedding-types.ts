/** Result of embedding a single text input. */
export interface EmbeddingResult {
  /** The embedding vector. */
  embedding: number[];
  /** Index in the input batch (for batch requests). */
  index: number;
}

/** Usage information for an embedding request. */
export interface EmbeddingUsage {
  promptTokens: number;
  totalTokens: number;
}

/** Response from an embedding request. */
export interface EmbeddingResponse {
  embeddings: EmbeddingResult[];
  model: string;
  usage: EmbeddingUsage;
}

/**
 * Interface for embedding providers.
 *
 * Separate from the chat Provider because embeddings are a different
 * capability: text in → float[] out, no tools, no streaming.
 */
export interface EmbeddingProvider {
  /** Embed one or more text inputs into vectors. */
  embed(input: string | string[]): Promise<EmbeddingResponse>;

  /** The dimensionality of vectors produced by this provider. */
  readonly dimensions: number;
}
