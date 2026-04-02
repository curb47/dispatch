import { describe, expect, it } from 'bun:test';
import { RoutingPipeline } from '../routing-pipeline';
import type { QueryExpander } from '../query-expander';
import type { VectorSearch } from '../vector-search';
import type { Reranker } from '../reranker';
import type { ExpandedQuery, SearchCandidate, RoutingPipelineConfig } from '../pipeline-types';
import type { RoutingDecision } from '../types';

function createMockExpander(expandedText: string): QueryExpander {
  return {
    expand: async (query: string): Promise<ExpandedQuery> => ({
      originalQuery: query,
      expandedText,
    }),
  } as QueryExpander;
}

function createMockVectorSearch(candidates: SearchCandidate[]): VectorSearch {
  return {
    search: async (
      _tenantId: string,
      _expandedText: string,
      _config?: RoutingPipelineConfig,
    ): Promise<SearchCandidate[]> => candidates,
  } as VectorSearch;
}

function createMockReranker(decision: RoutingDecision): Reranker {
  return {
    rerank: async (
      _originalQuery: string,
      _candidates: SearchCandidate[],
    ): Promise<RoutingDecision> => decision,
  } as Reranker;
}

describe('RoutingPipeline', () => {
  it('chains expand → search → rerank', async () => {
    const candidates: SearchCandidate[] = [
      {
        resourceKind: 'agent',
        resourceId: 'agent-1',
        descriptorText: 'compliance checking',
        distance: 0.1,
        name: 'compliance-checker',
        description: 'Checks compliance',
        capabilities: ['compliance'],
      },
    ];

    const decision: RoutingDecision = {
      type: 'agent',
      agentId: 'agent-1',
      reasoning: 'Best match',
    };

    const pipeline = new RoutingPipeline(
      createMockExpander('compliance validation'),
      createMockVectorSearch(candidates),
      createMockReranker(decision),
    );

    const result = await pipeline.route('tenant-1', 'Check compliance');

    expect(result.type).toBe('agent');
    if (result.type === 'agent') {
      expect(result.agentId).toBe('agent-1');
    }
  });

  it('returns no_match without calling reranker when search returns empty', async () => {
    let rerankerCalled = false;
    const reranker = {
      rerank: async () => {
        rerankerCalled = true;
        return {
          type: 'no_match' as const,
          reasoning: '',
          suggestedCapabilities: [],
        };
      },
    } as unknown as Reranker;

    const pipeline = new RoutingPipeline(
      createMockExpander('expanded text'),
      createMockVectorSearch([]),
      reranker,
    );

    const result = await pipeline.route('tenant-1', 'Find nothing');

    expect(result.type).toBe('no_match');
    expect(rerankerCalled).toBe(false);
  });

  it('passes expanded text to vector search, not original query', async () => {
    let searchedText = '';
    const vectorSearch = {
      search: async (
        _tenantId: string,
        expandedText: string,
      ) => {
        searchedText = expandedText;
        return [];
      },
    } as unknown as VectorSearch;

    const pipeline = new RoutingPipeline(
      createMockExpander('EXPANDED: compliance validation'),
      vectorSearch,
      createMockReranker({
        type: 'no_match',
        reasoning: '',
        suggestedCapabilities: [],
      }),
    );

    await pipeline.route('tenant-1', 'original query');

    expect(searchedText).toBe('EXPANDED: compliance validation');
  });

  it('passes original query (not expanded) to reranker', async () => {
    let rerankedQuery = '';
    const reranker = {
      rerank: async (
        originalQuery: string,
        _candidates: SearchCandidate[],
      ) => {
        rerankedQuery = originalQuery;
        return { type: 'agent' as const, agentId: 'a1', reasoning: 'test' };
      },
    } as unknown as Reranker;

    const candidates: SearchCandidate[] = [
      {
        resourceKind: 'agent',
        resourceId: 'a1',
        descriptorText: 'test',
        distance: 0.1,
        name: 'test',
        description: 'test',
      },
    ];

    const pipeline = new RoutingPipeline(
      createMockExpander('expanded text'),
      createMockVectorSearch(candidates),
      reranker,
    );

    await pipeline.route('tenant-1', 'my original query');

    expect(rerankedQuery).toBe('my original query');
  });

  it('passes tenantId to vector search', async () => {
    let searchedTenantId = '';
    const vectorSearch = {
      search: async (tenantId: string) => {
        searchedTenantId = tenantId;
        return [];
      },
    } as unknown as VectorSearch;

    const pipeline = new RoutingPipeline(
      createMockExpander('expanded'),
      vectorSearch,
      createMockReranker({
        type: 'no_match',
        reasoning: '',
        suggestedCapabilities: [],
      }),
    );

    await pipeline.route('tenant-42', 'query');

    expect(searchedTenantId).toBe('tenant-42');
  });

  it('passes config to vector search', async () => {
    let searchedConfig: RoutingPipelineConfig | undefined;
    const vectorSearch = {
      search: async (
        _tenantId: string,
        _expandedText: string,
        config?: RoutingPipelineConfig,
      ) => {
        searchedConfig = config;
        return [];
      },
    } as unknown as VectorSearch;

    const pipeline = new RoutingPipeline(
      createMockExpander('expanded'),
      vectorSearch,
      createMockReranker({
        type: 'no_match',
        reasoning: '',
        suggestedCapabilities: [],
      }),
    );

    await pipeline.route('tenant-1', 'query', { topN: 5, distanceThreshold: 0.5 });

    expect(searchedConfig).toEqual({ topN: 5, distanceThreshold: 0.5 });
  });
});
