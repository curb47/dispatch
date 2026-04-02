import { describe, expect, it } from 'bun:test';
import { OpenAIEmbeddingProvider } from '../openai-embedding';
import type { EmbeddingProvider } from '../embedding-types';

describe('OpenAIEmbeddingProvider', () => {
  it('implements EmbeddingProvider interface', () => {
    const provider: EmbeddingProvider = new OpenAIEmbeddingProvider('fake-key');
    expect(provider.dimensions).toBe(1536);
  });

  it('has default dimensions of 1536', () => {
    const provider = new OpenAIEmbeddingProvider('fake-key');
    expect(provider.dimensions).toBe(1536);
  });

  it('accepts custom dimensions', () => {
    const provider = new OpenAIEmbeddingProvider('fake-key', 'text-embedding-3-small', 512);
    expect(provider.dimensions).toBe(512);
  });

  it('accepts custom model', () => {
    const provider = new OpenAIEmbeddingProvider('fake-key', 'text-embedding-3-large', 3072);
    expect(provider.dimensions).toBe(3072);
  });
});
