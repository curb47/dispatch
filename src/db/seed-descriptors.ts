/**
 * Generates retrieval-optimized descriptors for all active agents,
 * workflows, and skills in the test tenant.
 *
 * Run after `bun run db:seed` to populate the resource_descriptors
 * table so the semantic routing pipeline has vector data to search.
 *
 * Usage: bun run db:seed-descriptors
 */

import { eq, and } from 'drizzle-orm';
import { db } from './client';
import { agentDefinitions, workflowDefinitions, skillDefinitions } from './schema';
import { createDescriptorGenerator } from '../router/descriptor-service';

const TEST_TENANT_ID = '00000000-0000-0000-0000-000000000001';

async function seedDescriptors() {
  const gen = createDescriptorGenerator();
  if (!gen) {
    console.error('Missing ANTHROPIC_API_KEY or OPENAI_API_KEY — cannot generate descriptors.');
    process.exit(1);
  }

  console.log('Generating descriptors...\n');

  // Agents
  const agents = await db
    .select()
    .from(agentDefinitions)
    .where(and(
      eq(agentDefinitions.tenantId, TEST_TENANT_ID),
      eq(agentDefinitions.status, 'active'),
    ));

  for (const agent of agents) {
    process.stdout.write(`  agent: ${agent.name} ... `);
    await gen.generate({
      resourceKind: 'agent',
      resourceId: agent.id,
      tenantId: agent.tenantId,
      name: agent.name,
      description: agent.description,
      capabilities: agent.capabilities,
      systemPrompt: agent.systemPrompt,
    });
    process.stdout.write('✓\n');
  }

  // Workflows
  const workflows = await db
    .select()
    .from(workflowDefinitions)
    .where(and(
      eq(workflowDefinitions.tenantId, TEST_TENANT_ID),
      eq(workflowDefinitions.status, 'active'),
    ));

  for (const workflow of workflows) {
    process.stdout.write(`  workflow: ${workflow.name} ... `);
    await gen.generate({
      resourceKind: 'workflow',
      resourceId: workflow.id,
      tenantId: workflow.tenantId,
      name: workflow.name,
      description: workflow.description,
    });
    process.stdout.write('✓\n');
  }

  // Skills
  const skills = await db
    .select()
    .from(skillDefinitions)
    .where(and(
      eq(skillDefinitions.tenantId, TEST_TENANT_ID),
      eq(skillDefinitions.status, 'active'),
    ));

  for (const skill of skills) {
    process.stdout.write(`  skill: ${skill.name} ... `);
    await gen.generate({
      resourceKind: 'skill',
      resourceId: skill.id,
      tenantId: skill.tenantId,
      name: skill.name,
      description: skill.description,
      instructions: skill.instructions,
    });
    process.stdout.write('✓\n');
  }

  const total = agents.length + workflows.length + skills.length;
  console.log(`\n--- Done: ${total} descriptor(s) generated ---`);
  process.exit(0);
}

seedDescriptors().catch((err) => {
  console.error('seed-descriptors failed:', err);
  process.exit(1);
});
