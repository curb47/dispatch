import { AnthropicProvider } from '../providers/anthropic';
import { OllamaEmbeddingProvider } from '../providers/ollama-embedding';
import { db } from '../db/client';
import { DescriptorGenerator } from './descriptor-generator';

const DEFAULT_OLLAMA_URL = 'http://localhost:11434';

/**
 * Creates a DescriptorGenerator from environment variables.
 * Returns null if required API keys are not configured — callers
 * should treat null as "descriptor generation unavailable" and continue.
 */
export function createDescriptorGenerator(): DescriptorGenerator | null {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) return null;

  const ollamaUrl = process.env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_URL;
  const embeddingModel = process.env.EMBEDDING_MODEL ?? 'nomic-embed-text';
  const embeddingDimensions = Number(process.env.EMBEDDING_DIMENSIONS) || 768;

  return new DescriptorGenerator(
    new AnthropicProvider(anthropicKey),
    new OllamaEmbeddingProvider(ollamaUrl, embeddingModel, embeddingDimensions),
    db,
  );
}
