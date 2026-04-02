import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { Router } from '../../router/router';
import { createProviderForAgent } from '../../execution/provider-factory';
import { executeAgentStream } from '../../execution/executor';
import { db } from '../../db/client';
import { agentDefinitions } from '../../db/schema';
import type { AppEnv } from '../types';
import type { AgentSummary, AvailableResources } from '../../router/types';

const routeRequestSchema = z.object({
  input: z.string().min(1),
});

const route = new Hono<AppEnv>();

async function getAvailableAgents(tenantId: string): Promise<AgentSummary[]> {
  return db
    .select({
      id: agentDefinitions.id,
      name: agentDefinitions.name,
      description: agentDefinitions.description,
      capabilities: agentDefinitions.capabilities,
    })
    .from(agentDefinitions)
    .where(and(
      eq(agentDefinitions.tenantId, tenantId),
      eq(agentDefinitions.status, 'active'),
    ));
}

function createRouter(): Router {
  const providerId = process.env.PLATFORM_AGENT_PROVIDER ?? 'anthropic';
  const model = process.env.PLATFORM_AGENT_MODEL ?? 'claude-sonnet-4-20250514';
  const provider = createProviderForAgent(providerId, model);
  return new Router(provider, model);
}

// POST /api/v1/stream — route a request to the best agent, then stream execution
route.post('/stream', zValidator('json', routeRequestSchema), async (c) => {
  const { input } = c.req.valid('json');
  const tenantId = c.get('tenantId');
  const userId = c.get('userId');

  const agents = await getAvailableAgents(tenantId);
  const resources: AvailableResources = { agents, workflows: [], skills: [] };
  const router = createRouter();
  const decision = await router.route(input, resources);

  if (decision.type === 'no_match') {
    return c.json({ error: decision.reasoning }, 404);
  }

  if (decision.type === 'workflow') {
    return c.json({ error: 'Workflow routing is not yet supported' }, 501);
  }

  // LLM may return the agent name instead of UUID — resolve either way
  const selectedAgent =
    agents.find((a) => a.id === decision.agentId) ??
    agents.find((a) => a.name === decision.agentId);
  const agentId = selectedAgent?.id ?? decision.agentId;
  const agentName = selectedAgent?.name ?? 'Unknown';

  return streamSSE(c, async (stream) => {
    await stream.writeSSE({
      event: 'routing_decision',
      data: JSON.stringify({
        type: 'routing_decision',
        agentId,
        agentName,
        reasoning: decision.reasoning,
      }),
    });

    const agentInput = decision.suggestedInput ?? input;

    for await (const event of executeAgentStream(agentId, agentInput, tenantId, userId)) {
      await stream.writeSSE({
        event: event.type,
        data: JSON.stringify(event),
      });
    }
  });
});

export default route;
