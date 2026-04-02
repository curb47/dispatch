import type { Provider } from '../providers/types';
import type { SearchCandidate } from './pipeline-types';
import type { RoutingDecision } from './types';
import { ROUTING_TOOLS, parseRoutingToolCall } from './routing-tools';

/**
 * Stage 3: Re-ranker.
 *
 * Takes top-N candidates from vector search and uses an LLM to pick
 * the best match. Uses tool_use for structured output, producing a
 * RoutingDecision.
 */
export class Reranker {
  constructor(private provider: Provider) {}

  async rerank(
    originalQuery: string,
    candidates: SearchCandidate[],
  ): Promise<RoutingDecision> {
    if (candidates.length === 0) {
      return {
        type: 'no_match',
        reasoning: 'No candidates found via semantic search',
        suggestedCapabilities: [],
      };
    }

    const candidateList = candidates
      .map((c, i) => {
        const parts = [
          `${i + 1}. [${c.resourceKind}] id=${c.resourceId}`,
          `   Name: ${c.name}`,
          `   Description: ${c.description}`,
          `   Distance: ${c.distance.toFixed(3)}`,
        ];
        if (c.capabilities?.length) {
          parts.push(`   Capabilities: ${c.capabilities.join(', ')}`);
        }
        return parts.join('\n');
      })
      .join('\n\n');

    const response = await this.provider.chat(
      [
        {
          role: 'user',
          content: `User query: "${originalQuery}"\n\nCandidate resources:\n\n${candidateList}\n\nSelect the best matching resource using one of the available tools.`,
        },
      ],
      ROUTING_TOOLS,
    );

    return parseRoutingToolCall(response.toolCalls, 'Re-ranker');
  }
}
