import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { eq, and } from 'drizzle-orm';
import { createToolSchema, updateToolSchema, statusChangeSchema } from '../../shared/schemas';
import { db } from '../../db/client';
import { toolDefinitions } from '../../db/schema';
import { NotFoundError } from '../../shared/errors';
import type { AppEnv } from '../types';

const tools = new Hono<AppEnv>();

// POST /api/v1/tools — create a new tool definition
tools.post('/', zValidator('json', createToolSchema), async (c) => {
  const body = c.req.valid('json');
  const tenantId = c.get('tenantId');
  const userId = c.get('userId');

  const [tool] = await db
    .insert(toolDefinitions)
    .values({ ...body, tenantId, createdBy: userId })
    .returning();

  return c.json(tool, 201);
});

// GET /api/v1/tools — list tools for tenant
tools.get('/', async (c) => {
  const tenantId = c.get('tenantId');
  const status = c.req.query('status');
  const type = c.req.query('type');
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200);
  const offset = Number(c.req.query('offset')) || 0;

  const conditions = [eq(toolDefinitions.tenantId, tenantId)];
  if (status) conditions.push(eq(toolDefinitions.status, status));
  if (type) conditions.push(eq(toolDefinitions.type, type));

  const results = await db
    .select()
    .from(toolDefinitions)
    .where(and(...conditions))
    .limit(limit)
    .offset(offset);

  return c.json(results);
});

// GET /api/v1/tools/:id — get tool by ID
tools.get('/:id', async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');

  const [tool] = await db
    .select()
    .from(toolDefinitions)
    .where(and(eq(toolDefinitions.id, id), eq(toolDefinitions.tenantId, tenantId)));

  if (!tool) throw new NotFoundError('Tool', id);

  return c.json(tool);
});

// PUT /api/v1/tools/:id — update tool definition
tools.put('/:id', zValidator('json', updateToolSchema), async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');
  const body = c.req.valid('json');

  const [updated] = await db
    .update(toolDefinitions)
    .set({ ...body, updatedAt: new Date() })
    .where(and(eq(toolDefinitions.id, id), eq(toolDefinitions.tenantId, tenantId)))
    .returning();

  if (!updated) throw new NotFoundError('Tool', id);

  return c.json(updated);
});

// PATCH /api/v1/tools/:id/status — change lifecycle status
tools.patch('/:id/status', zValidator('json', statusChangeSchema), async (c) => {
  const id = c.req.param('id');
  const tenantId = c.get('tenantId');
  const { status } = c.req.valid('json');

  const [updated] = await db
    .update(toolDefinitions)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(toolDefinitions.id, id), eq(toolDefinitions.tenantId, tenantId)))
    .returning();

  if (!updated) throw new NotFoundError('Tool', id);

  return c.json(updated);
});

export default tools;
