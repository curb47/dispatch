import type { Provider } from '../providers/types';
import type { ExpandedQuery } from './pipeline-types';
import { QUERY_EXPANSION_SYSTEM_PROMPT } from './prompts';

/**
 * Stage 1: Query Expansion.
 *
 * Takes a natural language user query and rewrites it into retrieval-friendly
 * capability statements. Uses a prompt paired with the DescriptorGenerator's
 * prompt so both produce text in the same semantic space.
 */
export class QueryExpander {
  constructor(private provider: Provider) {}

  async expand(query: string): Promise<ExpandedQuery> {
    const response = await this.provider.chat(
      [
        { role: 'user', content: QUERY_EXPANSION_SYSTEM_PROMPT },
        { role: 'assistant', content: 'Understood. I will rewrite queries into retrieval-friendly capability statements.' },
        { role: 'user', content: query },
      ],
      [],
    );

    return {
      originalQuery: query,
      expandedText: response.text ?? query,
    };
  }

  /** Exposed for testing — the system prompt used for expansion. */
  get systemPrompt(): string {
    return QUERY_EXPANSION_SYSTEM_PROMPT;
  }
}
