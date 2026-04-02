import { sql, eq, and, inArray } from 'drizzle-orm';
import { cosineDistance } from 'drizzle-orm/sql';
import type { EmbeddingProvider } from '../providers/embedding-types';
import { resourceDescriptors } from '../db/schema';
import { agentDefinitions, workflowDefinitions, skillDefinitions } from '../db/schema';
import type { SearchCandidate, RoutingPipelineConfig } from './pipeline-types';
import type { db as dbInstance } from '../db/client';

type Database = typeof dbInstance;

const DEFAULT_TOP_N = 10;
const DEFAULT_DISTANCE_THRESHOLD = 0.8;

/**
 * Stage 2: Vector Search.
 *
 * Embeds the expanded query, then performs cosine similarity search
 * against the resource_descriptors table using pgvector.
 * Returns top-N candidates joined with resource metadata.
 */
export class VectorSearch {
  constructor(
    private embeddingProvider: EmbeddingProvider,
    private db: Database,
  ) {}

  async search(
    tenantId: string,
    expandedText: string,
    config?: RoutingPipelineConfig,
  ): Promise<SearchCandidate[]> {
    const topN = config?.topN ?? DEFAULT_TOP_N;
    const threshold = config?.distanceThreshold ?? DEFAULT_DISTANCE_THRESHOLD;

    // 1. Embed the expanded query
    const embeddingResponse = await this.embeddingProvider.embed(expandedText);
    const queryEmbedding = embeddingResponse.embeddings[0].embedding;

    // 2. Vector search with cosine distance
    const distance = sql<number>`${cosineDistance(resourceDescriptors.embedding, queryEmbedding)}`;

    const results = await this.db
      .select({
        id: resourceDescriptors.id,
        resourceKind: resourceDescriptors.resourceKind,
        resourceId: resourceDescriptors.resourceId,
        descriptorText: resourceDescriptors.descriptorText,
        distance,
      })
      .from(resourceDescriptors)
      .where(
        and(
          eq(resourceDescriptors.tenantId, tenantId),
          sql`${distance} < ${threshold}`,
        ),
      )
      .orderBy(distance)
      .limit(topN);

    // 3. Enrich with metadata from definition tables
    return this.enrichCandidates(results);
  }

  private async enrichCandidates(
    results: Array<{
      id: string;
      resourceKind: string;
      resourceId: string;
      descriptorText: string;
      distance: number;
    }>,
  ): Promise<SearchCandidate[]> {
    const candidates: SearchCandidate[] = [];

    // Group by resource kind to minimize queries
    const agentIds = results.filter((r) => r.resourceKind === 'agent').map((r) => r.resourceId);
    const workflowIds = results.filter((r) => r.resourceKind === 'workflow').map((r) => r.resourceId);
    const skillIds = results.filter((r) => r.resourceKind === 'skill').map((r) => r.resourceId);

    // Fetch metadata for each kind
    const agentMap = await this.fetchAgentMetadata(agentIds);
    const workflowMap = await this.fetchWorkflowMetadata(workflowIds);
    const skillMap = await this.fetchSkillMetadata(skillIds);

    for (const result of results) {
      const kind = result.resourceKind as 'agent' | 'workflow' | 'skill';
      let name = '';
      let description = '';
      let capabilities: string[] | undefined;

      if (kind === 'agent') {
        const agent = agentMap.get(result.resourceId);
        if (!agent) continue;
        name = agent.name;
        description = agent.description;
        capabilities = agent.capabilities;
      } else if (kind === 'workflow') {
        const workflow = workflowMap.get(result.resourceId);
        if (!workflow) continue;
        name = workflow.name;
        description = workflow.description;
      } else {
        const skill = skillMap.get(result.resourceId);
        if (!skill) continue;
        name = skill.name;
        description = skill.description;
      }

      candidates.push({
        resourceKind: kind,
        resourceId: result.resourceId,
        descriptorText: result.descriptorText,
        distance: result.distance,
        name,
        description,
        capabilities,
      });
    }

    return candidates;
  }

  private async fetchAgentMetadata(
    ids: string[],
  ): Promise<Map<string, { name: string; description: string; capabilities: string[] }>> {
    if (ids.length === 0) return new Map();
    const agents = await this.db
      .select({
        id: agentDefinitions.id,
        name: agentDefinitions.name,
        description: agentDefinitions.description,
        capabilities: agentDefinitions.capabilities,
      })
      .from(agentDefinitions)
      .where(inArray(agentDefinitions.id, ids));

    return new Map(agents.map((a) => [a.id, a]));
  }

  private async fetchWorkflowMetadata(
    ids: string[],
  ): Promise<Map<string, { name: string; description: string }>> {
    if (ids.length === 0) return new Map();
    const workflows = await this.db
      .select({
        id: workflowDefinitions.id,
        name: workflowDefinitions.name,
        description: workflowDefinitions.description,
      })
      .from(workflowDefinitions)
      .where(inArray(workflowDefinitions.id, ids));

    return new Map(workflows.map((w) => [w.id, w]));
  }

  private async fetchSkillMetadata(
    ids: string[],
  ): Promise<Map<string, { name: string; description: string }>> {
    if (ids.length === 0) return new Map();
    const skills = await this.db
      .select({
        id: skillDefinitions.id,
        name: skillDefinitions.name,
        description: skillDefinitions.description,
      })
      .from(skillDefinitions)
      .where(inArray(skillDefinitions.id, ids));

    return new Map(skills.map((s) => [s.id, s]));
  }
}
