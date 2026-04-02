import type { QueryExpander } from './query-expander';
import type { VectorSearch } from './vector-search';
import type { Reranker } from './reranker';
import type { RoutingPipelineConfig } from './pipeline-types';
import type { RoutingDecision } from './types';

/**
 * Three-stage semantic routing pipeline.
 *
 * Orchestrates: QueryExpander → VectorSearch → Reranker
 *
 * Each stage is injected via constructor, making the pipeline testable
 * at every level:
 * - Mock the QueryExpander to test VectorSearch + Reranker
 * - Mock VectorSearch to test just the Reranker with known candidates
 * - Mock everything to test the pipeline's orchestration logic
 */
export class RoutingPipeline {
  constructor(
    private queryExpander: QueryExpander,
    private vectorSearch: VectorSearch,
    private reranker: Reranker,
  ) {}

  async route(
    tenantId: string,
    query: string,
    config?: RoutingPipelineConfig,
  ): Promise<RoutingDecision> {
    // Stage 1: Expand the query into capability statements
    const expanded = await this.queryExpander.expand(query);

    // Stage 2: Vector search with expanded text
    const candidates = await this.vectorSearch.search(
      tenantId,
      expanded.expandedText,
      config,
    );

    // Short-circuit: no candidates means no point calling the LLM
    if (candidates.length === 0) {
      return {
        type: 'no_match',
        reasoning: 'No resources matched the query via semantic search',
        suggestedCapabilities: [],
      };
    }

    // Stage 3: Re-rank candidates using original query (not expanded)
    return this.reranker.rerank(expanded.originalQuery, candidates);
  }
}
