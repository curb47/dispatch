# Dispatch — Agent Platform Architecture

## Overview

Dispatch is a multi-provider AI agent execution platform that manages the lifecycle, execution, and orchestration of AI agents. The platform follows a layered architecture:

1. **LLM Provider Abstraction** — Provider-agnostic interface with streaming support. Ships with Anthropic, OpenAI, and Google Gemini implementations.
2. **Agent Execution Engine** — Streaming agentic loop with tool integration, execution timeouts, and database-backed execution records.
3. **Tool System** — Database-defined tools (HTTP and builtin types) loaded dynamically per agent at execution time.
4. **Semantic Routing** — Three-stage pipeline (query expansion → vector search → re-ranking) for matching user queries to the right agent or workflow.
5. **Workflow Engine** — User-defined sequential workflows with human-in-the-loop approval steps.
6. **Skills** — Reusable packages of domain knowledge stored as definitions. Skills are explicit dependencies of agent definitions.
7. **React Chat UI** — Real-time streaming interface with model/theme switching, agent selection, and workflow support.

All resources are multi-tenant and scoped by `tenantId`. Workflows are user-defined (stored as JSON in the database), not code-defined.

---

## Technology Stack

- **Language**: TypeScript (strict mode, ESM modules)
- **Runtime**: Bun 1.2+
- **API Framework**: Hono
- **Database**: PostgreSQL 16 with pgvector (Docker, persistent volume)
- **LLM Providers**: Anthropic (`@anthropic-ai/sdk`), OpenAI (`openai`), Google Gemini (`@google/genai`)
- **Embeddings**: Ollama (nomic-embed-text, 768 dimensions) for semantic routing
- **Schema Validation**: Zod
- **ORM/Query**: Drizzle ORM
- **Logging**: pino
- **UI**: React 19, Tailwind CSS v4, Vite

---

## Project Structure

```
src/
├── providers/
│   ├── types.ts                 # Provider interface, streaming types
│   ├── anthropic.ts             # Anthropic Claude (Messages API)
│   ├── openai.ts                # OpenAI (Chat Completions API)
│   ├── gemini.ts                # Google Gemini (generateContent API)
│   ├── embedding-types.ts       # EmbeddingProvider interface
│   ├── ollama-embedding.ts      # Ollama local embedding provider
│   └── openai-embedding.ts      # OpenAI embedding provider
├── execution/
│   ├── executor.ts              # Agent execution entry point (sync + streaming)
│   ├── stream-agent.ts          # Streaming agentic loop (AsyncGenerator)
│   ├── routed-executor.ts       # Auto-routing: picks best agent, then executes
│   ├── workflow-runner.ts        # Sequential workflow engine with approval steps
│   ├── tool-loader.ts           # Load tools from DB for an agent
│   ├── http-tool-executor.ts    # HTTP tool execution with template substitution
│   ├── builtin-tools.ts         # In-process tools (config, model/theme switching)
│   ├── provider-factory.ts      # Create provider instances from env vars
│   ├── timeout.ts               # Async generator timeout wrapper
│   ├── model-catalog.ts         # Available models by provider
│   ├── theme-catalog.ts         # Available UI themes
│   ├── agent-events.ts          # AgentEvent discriminated union
│   ├── workflow-events.ts       # WorkflowEvent discriminated union
│   └── workflow-types.ts        # WorkflowStep type definitions
├── router/
│   ├── router.ts                # Brute-force LLM router (small resource sets)
│   ├── routing-pipeline.ts      # Three-stage semantic routing pipeline
│   ├── query-expander.ts        # Stage 1: query → capability statements
│   ├── vector-search.ts         # Stage 2: pgvector cosine similarity search
│   ├── reranker.ts              # Stage 3: LLM-based candidate re-ranking
│   ├── descriptor-generator.ts  # Generate + embed resource descriptors
│   ├── descriptor-service.ts    # Factory for DescriptorGenerator
│   ├── routing-tools.ts         # Tool schemas for structured routing decisions
│   ├── prompts.ts               # System prompts for query expansion + descriptors
│   ├── pipeline-types.ts        # Pipeline-level types
│   └── types.ts                 # Routing decision types
├── tools/
│   ├── types.ts                 # Tool interface
│   ├── registry.ts              # In-memory tool registry
│   ├── calculator.ts            # Demo: calculator tool
│   └── weather.ts               # Demo: weather tool
├── shared/
│   ├── errors.ts                # NotFoundError, ValidationError, ExecutionTimeoutError, etc.
│   └── schemas.ts               # Zod schemas for API validation
├── db/
│   ├── schema.ts                # Drizzle schema definitions
│   ├── client.ts                # Database client + connection pool
│   ├── seed.ts                  # Demo seed data
│   ├── seed-descriptors.ts      # Generate descriptors for seed data
│   └── init/
│       ├── 001-schema.sql       # Initial SQL schema
│       └── 002-pgvector.sql     # pgvector extension + HNSW index
├── api/
│   ├── server.ts                # Hono server setup
│   ├── types.ts                 # AppEnv type for Hono context
│   ├── routes/
│   │   ├── agents.ts            # CRUD for agent definitions
│   │   ├── skills.ts            # CRUD for skill definitions
│   │   ├── tools.ts             # CRUD for tool definitions
│   │   ├── workflows.ts         # CRUD + execution + approval
│   │   ├── execute.ts           # Direct + routed agent execution (SSE)
│   │   ├── route.ts             # Brute-force routing endpoint
│   │   └── mock.ts              # Mock HTTP endpoints for demos
│   └── middleware/
│       ├── tenant.ts            # Tenant context from headers (no auth)
│       └── error-handler.ts     # Global error handling
└── index.ts                     # CLI entry point
ui/
├── src/
│   ├── App.tsx                  # Main chat application
│   ├── api/
│   │   ├── client.ts            # API client with SSE streaming
│   │   └── sse-parser.ts        # Manual SSE parser for POST requests
│   ├── components/              # Chat UI components
│   └── ...
└── ...
```

---

## Local Development Setup

```bash
cp .env.example .env           # fill in API keys
bun install
bun run db:up                  # starts PostgreSQL with pgvector
bun run db:migrate             # pushes Drizzle schema
bun run db:seed                # loads demo agents, tools, workflows
bun run dev                    # starts API server (port 3100)
cd ui && bun install && bun run dev  # starts UI (port 5173)
```

---

## Provider Interface

All LLM providers implement a shared `Provider` interface (`src/providers/types.ts`):

```typescript
interface Provider {
  chat(messages: Message[], tools: ToolDefinition[]): Promise<ChatResponse>;
  stream(params: CompletionParams): AsyncIterable<StreamEvent>;
}
```

Messages use a normalized format with discriminated union roles:

```typescript
type Message =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; results: ToolResult[] };
```

Each provider translates to/from its SDK format:
- **Anthropic** — Messages API with streaming via `client.messages.stream()`
- **OpenAI** — Chat Completions API with streaming via `client.chat.completions.create({ stream: true })`
- **Gemini** — `generateContent` / `generateContentStream` with function calling

System prompts are injected as a user/assistant message pair at the start of the conversation (not as a separate parameter), keeping the `Provider` interface minimal.

---

## Agent Execution

### Streaming Agent Loop (`src/execution/stream-agent.ts`)

The core agentic loop is an `AsyncGenerator<AgentEvent>` that:

1. Sends messages to the provider via `provider.stream()`
2. Yields `text_delta` events in real-time as tokens arrive
3. Accumulates tool calls from the stream
4. Executes tools and yields `tool_call` / `tool_result` events
5. Loops back for the next LLM call until no tool calls remain or `maxIterations` is hit

### Executor (`src/execution/executor.ts`)

Wraps the agent loop with database persistence and timeout enforcement:

- `executeAgent()` — synchronous execution, returns complete result
- `executeAgentStream()` — streaming execution via `AsyncGenerator<AgentEvent>`
- Creates an `agent_executions` record (status: running → completed/failed/timed_out)
- Applies `withTimeout()` using the agent's `timeoutMs` (default 5 minutes)
- Supports execution overrides (provider, model, client context)

### Event Types

```typescript
type AgentEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; arguments: Record<string, unknown> }
  | { type: 'tool_result'; id: string; content: string }
  | { type: 'done'; executionId: string; output: string }
  | { type: 'error'; error: string }
  | { type: 'routing_decision'; agentId?: string; agentName?: string; reasoning: string };
```

---

## Tool System

### Tool Types

Two execution types, both stored in `tool_definitions`:

- **`http`** — Platform makes an HTTP request using the tool's config (url, method, headers, bodyTemplate). Template substitution via `{{argName}}` syntax.
- **`builtin`** — Maps to a code-level handler via `config.builtinId`. Current builtins: `get_config`, `set_model`, `set_theme`, `list_models`, `list_themes`.

### Tool Loading

`loadToolsForAgent()` performs a single JOIN query to batch-load all tools for an agent. HTTP tools are wrapped with `executeHttpTool()`, builtin tools with `buildBuiltinTool()`.

---

## Semantic Routing

Two routing approaches are implemented:

### Brute-Force Router (`src/router/router.ts`)

Formats all available resources into a single LLM prompt and asks it to pick the best match. Works well for small resource sets (< ~50 definitions). Currently wired into the API via `POST /api/v1/stream` (route.ts) and the routed executor.

### Three-Stage Routing Pipeline (`src/router/routing-pipeline.ts`)

For larger resource sets, uses a semantic search pipeline:

1. **Query Expansion** — LLM converts the user's question into capability statements that live in the same semantic space as resource descriptors.
2. **Vector Search** — pgvector cosine similarity search against pre-computed resource descriptor embeddings (768-dimensional, nomic-embed-text via Ollama).
3. **Re-ranking** — LLM re-ranks the top candidates with full metadata context.

### Descriptor Generation

At resource creation/update time, `DescriptorGenerator` generates retrieval-optimized text for each agent/skill/workflow and embeds it via the `EmbeddingProvider`. Descriptors are stored in the `resource_descriptors` table.

---

## Workflow Engine

Sequential workflow execution with human-in-the-loop approval steps (`src/execution/workflow-runner.ts`).

### Step Types

- **`agent`** — Runs a domain agent with a task description. Prior step outputs are passed as context.
- **`approval`** — Pauses the workflow and waits for user input. Displays the prior step's output as context.

### Execution Flow

1. Steps are topologically sorted respecting `dependsOn` (cycle detection included).
2. Steps execute sequentially. Each agent step streams events via the executor.
3. On approval steps, the workflow pauses (`status: waiting_for_approval`) and persists state.
4. Resume via `POST /api/v1/workflows/executions/:id/steps/:stepId/approve` continues from where it left off.

### Workflow Events

```typescript
type WorkflowEvent =
  | { type: 'workflow_started'; executionId: string }
  | { type: 'step_started'; stepId: string; stepName: string; agentName: string }
  | { type: 'step_agent_event'; stepId: string; event: AgentEvent }
  | { type: 'step_completed'; stepId: string; output: string }
  | { type: 'step_failed'; stepId: string; error: string }
  | { type: 'step_approval_requested'; stepId: string; stepName: string; prompt: string; priorOutput: string }
  | { type: 'workflow_paused'; executionId: string; pendingStepId: string }
  | { type: 'workflow_completed'; executionId: string }
  | { type: 'workflow_failed'; executionId: string; error: string };
```

---

## API Routes

All routes under `/api/v1/`, protected by tenant middleware (`X-Tenant-ID`, `X-User-ID` headers).

| Method | Path | Description |
|--------|------|-------------|
| POST | `/agents` | Create agent definition |
| GET | `/agents` | List agents (with status filter, search, pagination) |
| GET | `/agents/:id` | Get agent with skills and tools |
| PUT | `/agents/:id` | Update agent definition |
| PATCH | `/agents/:id/status` | Change lifecycle status |
| POST | `/skills` | Create skill definition |
| GET | `/skills` | List skills (with pagination) |
| GET | `/skills/:id` | Get skill by ID |
| PUT | `/skills/:id` | Update skill |
| PATCH | `/skills/:id/status` | Change lifecycle status |
| POST | `/tools` | Create tool definition |
| GET | `/tools` | List tools (with type filter, pagination) |
| GET | `/tools/:id` | Get tool by ID |
| PUT | `/tools/:id` | Update tool |
| PATCH | `/tools/:id/status` | Change lifecycle status |
| POST | `/workflows` | Create workflow definition |
| GET | `/workflows` | List workflows (with pagination) |
| GET | `/workflows/:id` | Get workflow by ID |
| PUT | `/workflows/:id` | Update workflow |
| PATCH | `/workflows/:id/status` | Change lifecycle status |
| POST | `/workflows/:id/stream` | Execute workflow (SSE) |
| POST | `/workflows/executions/:id/steps/:stepId/approve` | Approve workflow step (SSE) |
| POST | `/agents/:id/stream` | Execute agent directly (SSE) |
| POST | `/stream` (execute) | Execute with auto-routing (SSE) |
| POST | `/stream` (route) | Route to best agent (SSE) |

---

## Database Schema

All tables are tenant-scoped with UUID primary keys. Key tables:

- `agent_definitions` — Agent configs with provider, model, system prompt, timeouts
- `skill_definitions` — Domain knowledge packages with instructions and resources
- `tool_definitions` — Tool configs (HTTP or builtin) with input schemas
- `agent_tool_refs` / `agent_skill_refs` — Join tables for agent ↔ tool/skill relationships
- `agent_executions` — Execution records (status, input, output, token counts)
- `workflow_definitions` — Workflow configs with step graphs
- `workflow_executions` — Workflow execution state (step states, step outputs)
- `resource_descriptors` — LLM-generated descriptors with pgvector embeddings

Resource lifecycle: `draft` → `active` → `deprecated`

---

## Future Work

The following capabilities are specified but not yet implemented. See `specs/future/` for detailed designs:

- [**Prompt Composer**](../future/prompt-composer.md) — Runtime skill injection into system prompts
- [**Durable Execution**](../future/durable-execution.md) — Checkpoint/resume with EventBus and crash recovery
- [**Policy Engine**](../future/policy-engine.md) — Permission guards for tool execution
- [**Audit & Observability**](../future/audit-observability.md) — Structured audit logging and execution traces
- [**Platform Agent**](../future/platform-agent.md) — Singleton control-plane agent for orchestration
- [**Conversation Compaction**](../future/conversation-compaction.md) — Pluggable strategies for context window management
- [**Code Execution Sandbox**](../future/code-sandbox.md) — Docker-based sandboxed code execution
- [**Parallel Workflows**](../future/workflow-orchestration.md) — DAG-based parallel step execution with conditional dependencies
- [**Management UI**](../future/management-ui.md) — Admin interface for resource management
