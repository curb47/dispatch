import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { eq, and, sql } from 'drizzle-orm';
import { createAgentSchema, updateAgentSchema, statusChangeSchema } from '../../shared/schemas';
import { db } from '../../db/client';
import { agentDefinitions, agentSkillRefs, agentToolRefs, skillDefinitions, toolDefinitions } from '../../db/schema';
import { NotFoundError } from '../../shared/errors';
import { createDescriptorGenerator } from '../../router/descriptor-service';
import type { AppEnv } from '../types';

const agents = new Hono<AppEnv>();

// POST /api/v1/agents — create a new agent definition
agents.post('/', zValidator('json', createAgentSchema), async (c) => {
  const body = c.req.valid('json');
  const tenantId = c.get('tenantId');
  const userId = c.get('userId');
  const { skillIds, toolIds, ...agentData } = body;

  const [agent] = await db
    .insert(agentDefinitions)
    .values({ ...agentData, tenantId, createdBy: userId })
    .returning();

  if (skillIds?.length) {
    await db.insert(agentSkillRefs).values(
      skillIds.map((skillId, i) => ({
        agentDefinitionId: agent.id,
        skillDefinitionId: skillId,
        priority: i,
      })),
    );
  }

  if (toolIds?.length) {
    await db.insert(agentToolRefs).values(
      toolIds.map((toolId) => ({
        agentDefinitionId: agent.id,
        toolDefinitionId: toolId,
      })),
    );
  }

  createDescriptorGenerator()?.generate({
    resourceKind: 'agent',
    resourceId: agent.id,
    tenantId,
    name: agent.name,
    description: agent.description ?? '',
    capabilities: agent.capabilities ?? [],
    systemPrompt: agent.systemPrompt ?? undefined,
  }).catch((err) => console.error('[descriptor] generation failed:', err));

  return c.json(agent, 201);
});

// GET /api/v1/agents — list agents for tenant
agents.get('/', async (c) => {
  const tenantId = c.get('tenantId');
  const status = c.req.query('status') ?? 'active';
  const q = c.req.query('q');
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200);
  const offset = Number(c.req.query('offset')) || 0;

  const conditions = [
    eq(agentDefinitions.tenantId, tenantId),
    eq(agentDefinitions.status, status),
  ];

  if (q) {
    conditions.push(sql`(${agentDefinitions.name} ILIKE ${'%' + q + '%'} OR ${agentDefinitions.description} ILIKE ${'%' + q + '%'})`);
  }

  const results = await db
    .select()
    .from(agentDefinitions)
    .where(and(...conditions))
    .limit(limit)
    .offset(offset);

  return c.json(results);
});

// GET /api/v1/agents/:id — get agent by ID with skills and tools
agents.get('/:id', async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');

  const [agent] = await db
    .select()
    .from(agentDefinitions)
    .where(and(eq(agentDefinitions.id, id), eq(agentDefinitions.tenantId, tenantId)));

  if (!agent) throw new NotFoundError('Agent', id);

  const skills = await db
    .select({ id: skillDefinitions.id, name: skillDefinitions.name, description: skillDefinitions.description })
    .from(agentSkillRefs)
    .innerJoin(skillDefinitions, eq(agentSkillRefs.skillDefinitionId, skillDefinitions.id))
    .where(eq(agentSkillRefs.agentDefinitionId, id));

  const tools = await db
    .select({ id: toolDefinitions.id, name: toolDefinitions.name, description: toolDefinitions.description })
    .from(agentToolRefs)
    .innerJoin(toolDefinitions, eq(agentToolRefs.toolDefinitionId, toolDefinitions.id))
    .where(eq(agentToolRefs.agentDefinitionId, id));

  return c.json({ ...agent, skills, tools });
});

// PUT /api/v1/agents/:id — update agent definition
agents.put('/:id', zValidator('json', updateAgentSchema), async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');
  const body = c.req.valid('json');
  const { skillIds, toolIds, ...agentData } = body;

  const [existing] = await db
    .select({ id: agentDefinitions.id })
    .from(agentDefinitions)
    .where(and(eq(agentDefinitions.id, id), eq(agentDefinitions.tenantId, tenantId)));

  if (!existing) throw new NotFoundError('Agent', id);

  const [updated] = await db
    .update(agentDefinitions)
    .set({ ...agentData, updatedAt: new Date() })
    .where(eq(agentDefinitions.id, id))
    .returning();

  if (skillIds !== undefined) {
    await db.delete(agentSkillRefs).where(eq(agentSkillRefs.agentDefinitionId, id));
    if (skillIds.length) {
      await db.insert(agentSkillRefs).values(
        skillIds.map((skillId, i) => ({
          agentDefinitionId: id,
          skillDefinitionId: skillId,
          priority: i,
        })),
      );
    }
  }

  if (toolIds !== undefined) {
    await db.delete(agentToolRefs).where(eq(agentToolRefs.agentDefinitionId, id));
    if (toolIds.length) {
      await db.insert(agentToolRefs).values(
        toolIds.map((toolId) => ({
          agentDefinitionId: id,
          toolDefinitionId: toolId,
        })),
      );
    }
  }

  createDescriptorGenerator()?.generate({
    resourceKind: 'agent',
    resourceId: updated.id,
    tenantId,
    name: updated.name,
    description: updated.description ?? '',
    capabilities: updated.capabilities ?? [],
    systemPrompt: updated.systemPrompt ?? undefined,
  }).catch((err) => console.error('[descriptor] generation failed:', err));

  return c.json(updated);
});

// PATCH /api/v1/agents/:id/status — change lifecycle status
agents.patch('/:id/status', zValidator('json', statusChangeSchema), async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');
  const { status } = c.req.valid('json');

  const [updated] = await db
    .update(agentDefinitions)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(agentDefinitions.id, id), eq(agentDefinitions.tenantId, tenantId)))
    .returning();

  if (!updated) throw new NotFoundError('Agent', id);

  if (status !== 'active') {
    createDescriptorGenerator()?.delete('agent', id)
      .catch((err) => console.error('[descriptor] delete failed:', err));
  }

  return c.json(updated);
});

export default agents;
