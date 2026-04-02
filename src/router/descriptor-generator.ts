import { eq, and } from 'drizzle-orm';
import type { Provider } from '../providers/types';
import type { EmbeddingProvider } from '../providers/embedding-types';
import { resourceDescriptors } from '../db/schema';
import type { ResourceKind, ResourceDescriptor } from './pipeline-types';
import { DESCRIPTOR_GENERATION_SYSTEM_PROMPT } from './prompts';
import type { db as dbInstance } from '../db/client';

type Database = typeof dbInstance;

/** Input for generating a descriptor. */
export interface DescriptorInput {
  resourceKind: ResourceKind;
  resourceId: string;
  tenantId: string;
  name: string;
  description: string;
  capabilities?: string[];
  tags?: string[];
  systemPrompt?: string;
  instructions?: string;
}

/**
 * Generates and stores retrieval-optimized descriptors for resources.
 *
 * When an agent, workflow, or skill is created or updated:
 * 1. Uses an LLM to generate a normalized descriptor from the resource's metadata
 * 2. Embeds the descriptor using the EmbeddingProvider
 * 3. Upserts the result into the resource_descriptors table
 *
 * The LLM prompt is paired with QueryExpander's prompt — both produce
 * text in the same semantic space so vector similarity works.
 */
export class DescriptorGenerator {
  constructor(
    private provider: Provider,
    private embeddingProvider: EmbeddingProvider,
    private db: Database,
  ) {}

  async generate(input: DescriptorInput): Promise<ResourceDescriptor> {
    // 1. Build the resource description for the LLM
    const resourceDescription = this.buildResourceDescription(input);

    // 2. Generate descriptor text via LLM
    const response = await this.provider.chat(
      [
        { role: 'user', content: DESCRIPTOR_GENERATION_SYSTEM_PROMPT },
        { role: 'assistant', content: 'Understood. I will generate retrieval-optimized descriptors for resources.' },
        { role: 'user', content: resourceDescription },
      ],
      [],
    );

    const descriptorText = response.text ?? '';

    // 3. Embed the descriptor
    const embeddingResponse = await this.embeddingProvider.embed(descriptorText);
    const embedding = embeddingResponse.embeddings[0].embedding;

    // 4. Upsert into resource_descriptors
    const now = new Date();
    const [row] = await this.db
      .insert(resourceDescriptors)
      .values({
        tenantId: input.tenantId,
        resourceKind: input.resourceKind,
        resourceId: input.resourceId,
        descriptorText,
        embedding,
        embeddingModel: embeddingResponse.model,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [resourceDescriptors.resourceKind, resourceDescriptors.resourceId],
        set: {
          descriptorText,
          embedding,
          embeddingModel: embeddingResponse.model,
          updatedAt: now,
        },
      })
      .returning();

    return {
      id: row.id,
      tenantId: row.tenantId,
      resourceKind: row.resourceKind as ResourceKind,
      resourceId: row.resourceId,
      descriptorText: row.descriptorText,
      embedding: row.embedding,
      embeddingModel: row.embeddingModel,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async delete(resourceKind: ResourceKind, resourceId: string): Promise<void> {
    await this.db
      .delete(resourceDescriptors)
      .where(
        and(
          eq(resourceDescriptors.resourceKind, resourceKind),
          eq(resourceDescriptors.resourceId, resourceId),
        ),
      );
  }

  /** Exposed for testing — the system prompt used for generation. */
  get systemPrompt(): string {
    return DESCRIPTOR_GENERATION_SYSTEM_PROMPT;
  }

  private buildResourceDescription(input: DescriptorInput): string {
    const lines: string[] = [
      `Resource type: ${input.resourceKind}`,
      `Name: ${input.name}`,
      `Description: ${input.description}`,
    ];

    if (input.capabilities?.length) {
      lines.push(`Capabilities: ${input.capabilities.join(', ')}`);
    }
    if (input.tags?.length) {
      lines.push(`Tags: ${input.tags.join(', ')}`);
    }
    if (input.systemPrompt) {
      lines.push(`System prompt (summary): ${input.systemPrompt.slice(0, 500)}`);
    }
    if (input.instructions) {
      lines.push(`Instructions (summary): ${input.instructions.slice(0, 500)}`);
    }

    return lines.join('\n');
  }
}
