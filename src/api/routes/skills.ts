import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { eq, and } from 'drizzle-orm';
import { createSkillSchema, updateSkillSchema, statusChangeSchema } from '../../shared/schemas';
import { db } from '../../db/client';
import { skillDefinitions } from '../../db/schema';
import { NotFoundError } from '../../shared/errors';
import { createDescriptorGenerator } from '../../router/descriptor-service';
import type { AppEnv } from '../types';

const skills = new Hono<AppEnv>();

// POST /api/v1/skills — create a new skill definition
skills.post('/', zValidator('json', createSkillSchema), async (c) => {
  const body = c.req.valid('json');
  const tenantId = c.get('tenantId');
  const userId = c.get('userId');

  const [skill] = await db
    .insert(skillDefinitions)
    .values({ ...body, tenantId, createdBy: userId })
    .returning();

  createDescriptorGenerator()?.generate({
    resourceKind: 'skill',
    resourceId: skill.id,
    tenantId,
    name: skill.name,
    description: skill.description ?? '',
    instructions: skill.instructions,
  }).catch((err) => console.error('[descriptor] generation failed:', err));

  return c.json(skill, 201);
});

// GET /api/v1/skills — list skills for tenant
skills.get('/', async (c) => {
  const tenantId = c.get('tenantId');
  const status = c.req.query('status');
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200);
  const offset = Number(c.req.query('offset')) || 0;

  const conditions = [eq(skillDefinitions.tenantId, tenantId)];
  if (status) conditions.push(eq(skillDefinitions.status, status));

  const results = await db
    .select()
    .from(skillDefinitions)
    .where(and(...conditions))
    .limit(limit)
    .offset(offset);

  return c.json(results);
});

// GET /api/v1/skills/:id — get skill by ID
skills.get('/:id', async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');

  const [skill] = await db
    .select()
    .from(skillDefinitions)
    .where(and(eq(skillDefinitions.id, id), eq(skillDefinitions.tenantId, tenantId)));

  if (!skill) throw new NotFoundError('Skill', id);

  return c.json(skill);
});

// PUT /api/v1/skills/:id — update skill definition
skills.put('/:id', zValidator('json', updateSkillSchema), async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');
  const body = c.req.valid('json');

  const [updated] = await db
    .update(skillDefinitions)
    .set({ ...body, updatedAt: new Date() })
    .where(and(eq(skillDefinitions.id, id), eq(skillDefinitions.tenantId, tenantId)))
    .returning();

  if (!updated) throw new NotFoundError('Skill', id);

  createDescriptorGenerator()?.generate({
    resourceKind: 'skill',
    resourceId: updated.id,
    tenantId,
    name: updated.name,
    description: updated.description ?? '',
    instructions: updated.instructions ?? undefined,
  }).catch((err) => console.error('[descriptor] generation failed:', err));

  return c.json(updated);
});

// PATCH /api/v1/skills/:id/status — change lifecycle status
skills.patch('/:id/status', zValidator('json', statusChangeSchema), async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');
  const { status } = c.req.valid('json');

  const [updated] = await db
    .update(skillDefinitions)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(skillDefinitions.id, id), eq(skillDefinitions.tenantId, tenantId)))
    .returning();

  if (!updated) throw new NotFoundError('Skill', id);

  if (status !== 'active') {
    createDescriptorGenerator()?.delete('skill', id)
      .catch((err) => console.error('[descriptor] delete failed:', err));
  }

  return c.json(updated);
});

export default skills;
