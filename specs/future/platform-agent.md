# Platform Agent

> **Status:** Future — not yet implemented

A singleton, elevated control-plane agent that routes user requests to specialist domain agents, discovers capabilities, triggers workflows, and synthesizes results. Unlike domain agents, it is not stored in the database -- it is a code-level singleton with elevated permissions, configured via environment variables, and always available.

---

### Phase 11: Platform Agent

The platform agent is the system's control plane — a singleton, elevated LLM agent that routes user requests, discovers domain agents, triggers workflows, and synthesizes results. It is **NOT** a domain agent and is **NOT** stored in `agent_definitions`. It is fundamentally different from domain agents in several ways:

| | Platform Agent | Domain Agents |
|---|---|---|
| **Lifecycle** | Singleton, always available | User-created, versioned, draft → active → deprecated |
| **Stored where** | Code (hardcoded prompt + tools) | Database (`agent_definitions` table) |
| **Permissions** | Elevated — can read all agent/workflow registries, delegate to any agent | Scoped — only has permissions declared in its definition |
| **Provider/model** | Configured via environment (`PLATFORM_AGENT_PROVIDER`, `PLATFORM_AGENT_MODEL`) | Configured per-agent in the definition |
| **Token budget** | Higher defaults (30 iterations, 200k budget) | Per-definition limits |
| **Skills** | None — its knowledge is the platform itself | Explicit skill dependencies |
| **Execution record** | Still tracked in `agent_executions` with a special `agentDefinitionId: '__platform__'` | Normal execution records |

**File: `src/platform-agent/platform-tools.ts`**

```typescript
const platformTools: RuntimeToolDefinition[] = [
  {
    name: 'discover_agents',
    description: 'Search for agents that can handle a specific capability.',
    inputSchema: { /* ... */ },
    handler: async (input, context) => {
      const agents = await agentDiscovery.search(context.tenantId, {
        capability: input.capability as string,
        dataClassification: input.dataClassification as string,
        status: 'active',
      });
      return JSON.stringify(agents.map(a => ({
        id: a.id, name: a.name, description: a.description, capabilities: a.capabilities,
        providerId: a.providerId, model: a.model,
      })));
    },
  },
  {
    name: 'delegate_task',
    description: 'Delegate a task to a specific domain agent. The agent runs in its own execution context with its own provider/model.',
    inputSchema: { /* ... */ },
    handler: async (input, context) => {
      // delegate_task is non-streaming from the platform agent's perspective.
      // The sub-agent runs its own streaming loop internally, but the platform
      // agent receives the final result as a tool response.
      const result = await agentExecutor.execute({
        agentDefinitionId: input.agentDefinitionId as string,
        input: `${input.task}\n\nContext:\n${input.context ?? ''}`,
        context: { ...context, parentExecutionId: context.executionId },
      });
      if (result.result) return result.result.finalResponse;
      return JSON.stringify({ status: 'paused', executionId: result.executionId });
    },
  },
  {
    name: 'list_workflows',
    description: 'List available workflows that can be triggered.',
    inputSchema: { /* ... */ },
    handler: async (input, context) => {
      const workflows = await workflowRegistry.list(context.tenantId, { status: 'active' });
      return JSON.stringify(workflows.map(w => ({
        id: w.id, name: w.name, description: w.description,
      })));
    },
  },
  {
    name: 'trigger_workflow',
    description: 'Start a user-defined workflow.',
    inputSchema: { /* ... */ },
    handler: async (input, context) => {
      const executionId = await workflowRunner.start(
        input.workflowDefinitionId as string,
        input.input,
        context,
      );
      return JSON.stringify({ status: 'started', workflowExecutionId: executionId });
    },
  },
  {
    name: 'check_execution_status',
    description: 'Check the status of a running agent or workflow execution.',
    inputSchema: { /* ... */ },
    handler: async (input, context) => {
      const execution = await db.getExecution(input.executionId as string);
      return JSON.stringify({
        status: execution.status,
        output: execution.output,
        iterations: execution.currentIteration,
      });
    },
  },
  {
    name: 'request_human_approval',
    description: 'Pause and request human approval for a high-risk action.',
    inputSchema: { /* ... */ },
    handler: async (input, context) => {
      return JSON.stringify({ requiresApproval: true, action: input.action, reason: input.reason });
    },
  },
];
```

**File: `src/platform-agent/platform-prompt.ts`**

```typescript
export const PLATFORM_AGENT_PROMPT = `You are the platform agent for an enterprise AI agent platform.
You are the control plane — not a domain specialist. Your job is to route requests to
the right specialist agents and workflows, then synthesize their results.

## Your Capabilities
- Discover and delegate to specialist agents for ad-hoc tasks
- Trigger pre-defined workflows for structured multi-step processes
- Monitor execution status and synthesize results

## Decision Framework
1. If the user's request matches an existing workflow, trigger that workflow.
2. If no workflow exists but suitable agents are available, compose them ad-hoc.
3. If neither exists, tell the user what's missing and what capabilities would be needed.

## Execution
1. UNDERSTAND the request — identify capabilities needed.
2. CHECK for matching workflows using list_workflows.
3. If a workflow matches, use trigger_workflow.
4. If no workflow matches, DISCOVER agents using discover_agents.
5. DELEGATE using delegate_task with clear task descriptions.
6. REVIEW results — re-delegate with refined instructions if needed.
7. SYNTHESIZE results into a coherent response.

## Context Passing
When delegating to agents, structure the input as:
- TASK: Clear, specific, actionable description
- CONTEXT: Background the agent needs (it cannot see this conversation)
- CONSTRAINTS: Restrictions or requirements
- OUTPUT FORMAT: Expected response format

## Rules
- Always discover before delegating — never assume agents exist.
- For irreversible actions, use request_human_approval.
- If a sub-agent fails, retry once with refined instructions, then report failure.
- Never fabricate results. If an agent returns an error, report it.
- Pass minimum necessary context to sub-agents.
`;
```

**File: `src/platform-agent/platform-agent.ts`**

```typescript
import { providerRegistry } from '../providers/provider-registry';
import { platformTools } from './platform-tools';
import { PLATFORM_AGENT_PROMPT } from './platform-prompt';
import type { DurableExecutor } from '../runtime/execution/durable-executor';

const PLATFORM_PROVIDER_ID = process.env.PLATFORM_AGENT_PROVIDER ?? 'anthropic';
const PLATFORM_MODEL = process.env.PLATFORM_AGENT_MODEL ?? 'claude-sonnet-4-20250514';

/**
 * The platform agent. Unlike domain agents, this is:
 * - Not stored in the database — it's a code-level singleton
 * - Always available — no lifecycle management
 * - Configured via environment variables, not API calls
 * - Tracked in agent_executions with agentDefinitionId: '__platform__'
 *
 * Uses DurableExecutor.startCustom() so it gets the same durability guarantees
 * as domain agents: event persistence, EventBus publishing, SSE reconnection.
 */
export async function startPlatformAgent(
  request: string,
  context: ExecutionContext,
  durableExecutor: DurableExecutor,
): Promise<{ executionId: string }> {
  const provider = providerRegistry.get(PLATFORM_PROVIDER_ID);

  return durableExecutor.startCustom({
    agentDefinitionId: '__platform__',
    provider,
    model: PLATFORM_MODEL,
    systemPrompt: PLATFORM_AGENT_PROMPT,
    tools: platformTools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
    input: request,
    context,
    maxIterations: 30,
    onToolCall: async (toolCall) => {
      // Platform agent has elevated permissions — no policy check needed
      // for its own tools (which are platform operations, not data access).
      const tool = platformTools.find(t => t.name === toolCall.name);
      if (!tool) return { toolUseId: toolCall.id, content: `Unknown tool: ${toolCall.name}`, isError: true };
      return { toolUseId: toolCall.id, content: await tool.handler(toolCall.input, context) };
    },
  });
}
```

The key API endpoint for the platform agent:

```typescript
// In src/api/routes/execute.ts
import { streamSSE } from 'hono/streaming';

// Helper: pipes IndexedAgentEvents from durableExecutor.subscribe() into an SSE stream.
// Event IDs come from the IndexedAgentEvent (assigned by the background task),
// NOT from a local counter — this is critical for reconnection to work correctly
// across different server instances.
async function pipeAgentEvents(
  eventSource: AsyncGenerator<IndexedAgentEvent>,
  stream: SSEStreamingApi,
): Promise<void> {
  for await (const { eventId, event } of eventSource) {
    const id = String(eventId);

    switch (event.type) {
      case 'text_delta':
        await stream.writeSSE({ id, event: 'text', data: JSON.stringify({ text: event.text }) });
        break;
      case 'reasoning_delta':
        await stream.writeSSE({ id, event: 'reasoning', data: JSON.stringify({ text: event.text }) });
        break;
      case 'tool_call':
        await stream.writeSSE({ id, event: 'tool_call', data: JSON.stringify({ name: event.toolUse.name, id: event.toolUse.id }) });
        break;
      case 'tool_result':
        await stream.writeSSE({ id, event: 'tool_result', data: JSON.stringify({ id: event.toolUseId, result: event.result }) });
        break;
      case 'compaction':
        await stream.writeSSE({ id, event: 'compaction', data: JSON.stringify({ beforeTokens: event.beforeTokens, afterTokens: event.afterTokens }) });
        break;
      case 'user_message_injected':
        await stream.writeSSE({ id, event: 'user_message_injected', data: JSON.stringify({ count: event.messageCount }) });
        break;
      case 'iteration_complete':
        await stream.writeSSE({ id, event: 'iteration_complete', data: JSON.stringify({ iteration: event.state.iteration, tokenUsage: event.state.tokenUsage }) });
        break;
      case 'error':
        await stream.writeSSE({ id, event: 'error', data: JSON.stringify({ error: event.error }) });
        break;
      case 'done':
        await stream.writeSSE({ id, event: 'done', data: JSON.stringify({ executionId: event.result.executionId }) });
        break;
    }
  }
}

// POST /api/v1/execute — primary entrypoint: sends request to the platform agent
// Now goes through DurableExecutor.startCustom() for full durability guarantees:
// event persistence, EventBus publishing, SSE reconnection support.
execute.post('/', zValidator('json', executeRequestSchema), (c) => {
  const { request } = c.req.valid('json');
  const context = buildExecutionContext(c);

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => { /* execution continues in background */ });
    const { executionId } = await startPlatformAgent(request, context, durableExecutor);
    await pipeAgentEvents(durableExecutor.subscribe(executionId), stream);
  });
});

// POST /api/v1/execute/agent/:id — direct agent execution (bypasses platform agent)
execute.post('/agent/:id', zValidator('json', directExecuteSchema), (c) => {
  const agentId = c.req.param('id');
  const { input } = c.req.valid('json');
  const context = buildExecutionContext(c);

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => { /* execution continues in background */ });
    const { executionId } = await durableExecutor.start({ agentDefinitionId: agentId, input, context });
    await pipeAgentEvents(durableExecutor.subscribe(executionId), stream);
  });
});

// GET /api/v1/execute/stream/:executionId — reconnect to an existing execution's SSE stream
// Clients pass Last-Event-ID header to resume from where they left off.
execute.get('/stream/:executionId', (c) => {
  const executionId = c.req.param('executionId');
  const lastEventId = c.req.header('Last-Event-ID');
  const fromEventId = lastEventId ? parseInt(lastEventId, 10) : undefined;

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => { /* client disconnected again — execution still running */ });
    await pipeAgentEvents(durableExecutor.subscribe(executionId, fromEventId), stream);
  });
});
```
