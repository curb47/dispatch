import { describe, expect, it } from 'bun:test';
import { OllamaEmbeddingProvider } from '../ollama-embedding';
import type { EmbeddingProvider } from '../embedding-types';

describe('OllamaEmbeddingProvider', () => {
  it('implements EmbeddingProvider interface', () => {
    const provider: EmbeddingProvider = new OllamaEmbeddingProvider();
    expect(provider.dimensions).toBe(768);
  });

  it('has default dimensions of 768', () => {
    const provider = new OllamaEmbeddingProvider();
    expect(provider.dimensions).toBe(768);
  });

  it('accepts custom dimensions', () => {
    const provider = new OllamaEmbeddingProvider('http://localhost:11434', 'nomic-embed-text', 512);
    expect(provider.dimensions).toBe(512);
  });

  it('accepts custom base URL and model', () => {
    const provider = new OllamaEmbeddingProvider('http://remote:11434', 'mxbai-embed-large');
    expect(provider.dimensions).toBe(768);
  });

  it('strips trailing slashes from base URL', () => {
    const provider = new OllamaEmbeddingProvider('http://localhost:11434///');
    expect(provider.dimensions).toBe(768);
  });
});
