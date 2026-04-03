# Architecture

## Layers

```
┌─────────────────────────────────────────────────────────┐
│                       React UI                          │
│  App.tsx · chat-reducer · SSE parser · components       │
└───────────────────────────┬─────────────────────────────┘
                            │ SSE (POST → EventSource)
┌───────────────────────────▼─────────────────────────────┐
│                      Hono API                           │
│  /api/v1/agents · /workflows · /tools · /skills         │
│  /api/v1/agents/:id/stream · /auto                      │
│  middleware: tenant extraction, error mapping           │
└──────────────┬────────────────────────┬─────────────────┘
               │                        │
┌──────────────▼──────────┐  ┌──────────▼──────────────────┐
│       Router            │  │     Execution Engine        │
│  brute-force (default)  │  │  executor · stream-agent    │
│  semantic pipeline      │  │  workflow-runner            │
│  (query expand →        │  │  tool-loader                │
│   vector search →       │  └──────────────┬──────────────┘
│   rerank)               │                 │
└─────────────────────────┘  ┌──────────────▼──────────────┐
                              │        Providers            │
                              │  AnthropicProvider          │
                              │  OpenAIProvider             │
                              │  GeminiProvider             │
                              └─────────────────────────────┘
```

### Layer Boundaries

| Layer | Owns | Does NOT own |
|-------|------|-------------|
| **Providers** | SDK translation, message format conversion, streaming | Business logic, tool execution, orchestration |
| **Tools** | Input validation, HTTP execution, result formatting | Provider awareness, conversation state |
| **Execution Engine** | Agent loop orchestration, workflow step sequencing, history | SDK details, tool implementation, routing |
| **Router** | Resource selection, routing decisions, descriptor indexing | Execution, tool calling |
| **API** | HTTP interface, request validation, SSE encoding | Business logic |
| **React UI** | Rendering, streaming state, user interaction | Server-side concerns |

---

## Core Interfaces

### Provider

All LLM providers implement a single interface (`src/providers/types.ts`):

```typescript
interface Provider {
  chat(messages: Message[], tools: ToolDefinition[]): Promise<ChatResponse>;
  stream(params: CompletionParams): AsyncIterable<StreamEvent>;
}
```

`chat()` is used for non-streaming execution and by the router. `stream()` is used by the execution engine for real-time responses.

Providers are created via factory functions:
```typescript
createAnthropicProvider(apiKey, model?)  // → Provider
createOpenAIProvider(apiKey, model?)     // → Provider
createGeminiProvider(apiKey, model?)     // → Provider
```

The `createProviderForAgent(providerId, model)` factory in `src/execution/provider-factory.ts` reads the API key from env and returns the right implementation based on `providerId`.

### Message

The `Message` type is a discriminated union shared across all layers:

```typescript
type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; results: ToolResult[] };
```

Each provider translates this to its SDK's format:
- **Anthropic**: Tool results become `role: "user"` with `tool_result` content blocks
- **OpenAI**: Tool results become individual `role: "tool"` messages (flatMapped)
- **Gemini**: Tool results become `functionResponse` parts in a `role: "user"` turn

### StreamEvent

Low-level events yielded by provider `stream()` methods:

```typescript
interface StreamEvent {
  type: string;        // "text_delta" | "tool_call" | "done"
  content?: string;    // text chunk
  toolCall?: ToolCall; // assembled tool call (after stream completes)
}
```

### AgentEvent

High-level events sent to clients via SSE (`src/execution/agent-events.ts`):

```typescript
type AgentEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; arguments: Record<string, unknown> }
  | { type: 'tool_result'; id: string; content: string }
  | { type: 'budget_update'; inputTokens: number; outputTokens: number }
  | { type: 'loop_complete'; output: string; stopReason: StopReason }
  | { type: 'done'; executionId: string; output: string; stopReason: StopReason }
  | { type: 'error'; error: string; stopReason: StopReason }
  | { type: 'routing_decision'; agentId?: string; agentName?: string; workflowId?: string; workflowName?: string; reasoning: string }
```

### Tool

```typescript
interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;  // JSON Schema
  execute(args: Record<string, unknown>): Promise<string>;
}
```

Tools are registered in a `ToolRegistry` and loaded from the DB per-agent by `loadToolsForAgent()` in `src/execution/tool-loader.ts`.

---

## Execution Flow

### Agent Streaming

```
POST /api/v1/agents/:id/stream
         │
         ▼
  executeAgentStream(agentId, input, tenantId, userId)
         │
         ├── load agent definition from DB
         ├── load tools via JOIN (tool-loader)
         ├── createProviderForAgent(providerId, model)
         │
         ▼
  runAgentStream(messages, provider, registry)
         │
         ├── provider.stream(params)  →  StreamEvent[]
         │         │
         │         ├── text_delta  →  yield AgentEvent(text_delta)
         │         ├── tool_call   →  execute tool → yield AgentEvent(tool_call, tool_result)
         │         │                  append results → loop
         │         └── done        →  persist execution record → yield AgentEvent(done)
         │
         ▼
  SSE stream → React UI
```

### Auto-routing

```
POST /api/v1/auto
         │
         ▼
  executeRoutedStream(input, tenantId, userId)
         │
         ├── load all active agents + workflows from DB
         ├── Router.route(input, resources)
         │         └── LLM call with all resource names + descriptions
         │             → RoutingDecision { type: 'agent'|'workflow', id, reasoning }
         │
         ├── yield AgentEvent(routing_decision)
         │
         └── delegate to executeAgentStream or executeWorkflowStream
```

### Workflow Execution

```
POST /api/v1/workflows/:id/stream
         │
         ▼
  executeWorkflowStream(workflowId, input, tenantId, userId)
         │
         ├── load workflow definition (steps array from DB)
         ├── topological sort of steps (respects dependsOn)
         ├── create workflow execution record (status: running)
         │
         └── for each step (in order):
               │
               ├── type: 'agent'
               │     └── executeAgentStream(agentId, taskDescription + context)
               │         └── yields step_agent_event wrappers
               │
               └── type: 'approval'
                     ├── yield step_approval_requested
                     ├── yield workflow_paused
                     └── [waits for POST .../steps/:stepId/approve]
                           └── resume: inject response → continue steps
```

---

## Routing Strategies

### Brute-force Router (default)

`src/router/router.ts` — loads all active agents and workflows, makes a single LLM call with all resource names and descriptions, uses tool calling to select the best match. Returns reasoning alongside the decision.

Works well for <50 resources. Used by default in `executeRoutedStream`.

### Semantic Routing Pipeline

`src/router/routing-pipeline.ts` — three-stage pipeline for larger resource sets:

1. **Query Expansion** — LLM generates 3-5 interpretations of the user query
2. **Vector Search** — queries `resource_descriptors` via pgvector `<->` operator
3. **Re-ranking** — LLM scores candidates and selects the best match

Requires descriptors to be generated for resources. Run `bun run db:seed-descriptors` after seeding, or wire `createDescriptorGenerator().generate()` into CRUD routes (already done for agents, workflows, and skills).

---

## Database Schema

All tables are:
- **Tenant-scoped** — every row has `tenantId`
- **Lifecycle-managed** — `status`: `draft` → `active` → `deprecated`
- **Timestamped** — `createdAt`, `updatedAt`, `createdBy`

| Table | Purpose |
|-------|---------|
| `agent_definitions` | Agent configs: provider, model, system prompt, capabilities |
| `workflow_definitions` | Workflow configs: steps array (JSONB) |
| `tool_definitions` | Tool configs: HTTP URL templates, input schema |
| `skill_definitions` | Skill packages: instructions, knowledge resources |
| `agent_tool_refs` | M:N join — agents ↔ tools |
| `agent_skill_refs` | M:N join — agents ↔ skills |
| `agent_executions` | Execution records: status, input, output, token counts |
| `workflow_executions` | Workflow execution state: step outputs, approval responses |
| `tool_execution_logs` | Audit trail for sandboxed tool executions |
| `execution_metrics` | Pre-aggregated metrics (tokens, duration, stop reason, error category) |
| `resource_descriptors` | pgvector embeddings for semantic routing |

---

## Execution Safeguards

### Token Budget (`src/execution/token-budget.ts`)

Controls cost by tracking token usage per execution. At 80% of `maxTokenBudget`, enters "wrap-up" mode — the agent gets one final turn with an instruction to conclude. At 100%, execution stops with `budget_exhausted` stop reason.

### Tool Sandbox (`src/execution/tool-sandbox.ts`)

Wraps every tool execution with input validation (JSON Schema), permission tier enforcement (`read`, `write`, `execute`), and structured audit logging to `tool_execution_logs`.

### Stop Reasons (`src/execution/stop-reasons.ts`)

Every execution ends with a classified reason: `end_turn`, `max_iterations`, `budget_wrap_up`, `budget_exhausted`, `timeout`, `provider_error`, `tool_error`, or `cancelled`. Used for metrics and error categorization.

### Crash Recovery (`src/execution/reaper.ts`)

Runs at server startup. Marks executions stuck in "running" status (past `timeoutMs` + grace period) as "crashed" so they don't accumulate as zombies.

### Execution Metrics (`src/execution/metrics-collector.ts`)

Writes pre-aggregated metrics on execution completion — token counts, duration, provider, model, stop reason, error category. Queryable via `GET /api/v1/metrics`.

---

## Adding a New Provider

1. Create `src/providers/{name}.ts`
2. Export a class implementing `Provider` with `chat()` and `stream()`
3. Keep a `create{Name}Provider(apiKey, model?)` convenience factory
4. Register in `src/execution/provider-factory.ts`: add to `PROVIDER_CLASSES` and `ENV_KEY_MAP`
5. Add the API key variable to `.env.example`

## Adding a New Tool (via API)

HTTP tools are defined entirely in the database — no code changes needed:

```json
{
  "name": "get_price",
  "description": "Look up the current price of a stock ticker",
  "type": "http",
  "inputSchema": {
    "type": "object",
    "properties": { "ticker": { "type": "string" } },
    "required": ["ticker"]
  },
  "config": {
    "url": "https://query1.finance.yahoo.com/v8/finance/chart/{{ticker}}",
    "method": "GET",
    "headers": { "Accept": "application/json" }
  }
}
```

Post to `POST /api/v1/tools`, then link to an agent via `PUT /api/v1/agents/:id`.

## Adding a New Tool (in code)

1. Create `src/tools/{name}.ts`
2. Export a `const` implementing `Tool`
3. Register in your entry point: `registry.register(myTool)`
