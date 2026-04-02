# Agent Platform Architecture — Implementation Spec

## Overview

Build an enterprise agent platform that manages the lifecycle, execution, and orchestration of AI agents. The platform follows a layered architecture:

1. **Platform Runtime** (deterministic) — The "kernel" that manages agent execution, permissions, and observability.
2. **LLM Provider Abstraction** — Provider-agnostic interface with streaming support. Ships with Anthropic and OpenAI implementations. Agents specify their provider and model.
3. **Skills** — Reusable packages of domain knowledge (instructions, reference data, scripts) that agents load to become specialists. Skills are explicit dependencies of agent definitions, not dynamically discovered at runtime.
4. **Platform Agent** (agentic) — A singleton, elevated LLM agent that serves as the system's control plane. Routes user requests, discovers domain agents, triggers workflows, and synthesizes results. It is **not** a domain agent — it has different lifecycle, permissions, and configuration.
5. **Agent Execution Sandbox** — Isolated environments where individual domain agents run their own agentic loops with streaming output.
6. **Workflow Engine** — A user-definable workflow system backed by PostgreSQL, supporting durable execution, human-in-the-loop pauses, and resume-from-checkpoint.
7. **Code Execution Sandbox** — Docker-based sandboxed environments where agents can write and execute Python, Bash, and JavaScript code. Opt-in per agent via `sandboxConfig`. Sandboxes persist across tool calls within an execution but are not checkpointed.

Workflows are user-defined (not code-defined), stored as configuration in the database, and interpreted at runtime by the platform. This allows enterprise users to create, modify, and compose agent workflows without deploying code.

Skills follow the [Agent Skills open standard](https://agentskills.io) published by Anthropic. A Skill is a package of instructions and resources — like an onboarding guide for a new hire — that enriches an agent's domain knowledge. Unlike Anthropic's dynamic discovery model (where the LLM decides which skills to load), this platform makes skills **explicit dependencies** of agent definitions. The runtime always injects referenced skills into the agent's context — the LLM never decides whether to use them.

---

## Technology Stack

- **Language**: TypeScript (strict mode, ESM modules)
- **Runtime**: Bun 1.2+
- **API Framework**: Hono
- **Database**: PostgreSQL 16 (Docker, persistent volume)
- **LLM Providers**: Provider-agnostic via `LLMProvider` interface. Ships with Anthropic (`@anthropic-ai/sdk`), OpenAI (`openai`), and Google Gemini (`@google/genai`) implementations.
- **Schema Validation**: Zod
- **ORM/Query**: Drizzle ORM (type-safe, thin, no magic)
- **Logging**: pino

---

## Local Development Setup

### Docker PostgreSQL with Persistent Storage

**File: `docker-compose.yml`**

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:16-alpine
    container_name: agent-platform-db
    restart: unless-stopped
    environment:
      POSTGRES_USER: agent_platform
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-localdev}
      POSTGRES_DB: agent_platform
    ports:
      - '5432:5432'
    volumes:
      # Persistent storage — data survives container restarts
      - pgdata:/var/lib/postgresql/data
      # Auto-run schema on first start
      - ./src/db/init:/docker-entrypoint-initdb.d
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U agent_platform']
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  pgdata:
    driver: local
```

**File: `.env`**

```bash
# Database
POSTGRES_PASSWORD=localdev
DATABASE_URL=postgresql://agent_platform:localdev@localhost:5432/agent_platform

# LLM Providers (configure the ones you need)
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
GEMINI_API_KEY=...

# Default LLM provider for the platform agent
PLATFORM_AGENT_PROVIDER=anthropic
PLATFORM_AGENT_MODEL=claude-sonnet-4-20250514

# Server
PORT=3000
LOG_LEVEL=debug

# Code Execution Sandbox
SANDBOX_PROVIDER=docker
DOCKER_SOCKET_PATH=/var/run/docker.sock
SANDBOX_DEFAULT_MEMORY_MB=512
SANDBOX_DEFAULT_NETWORK=false
SANDBOX_SWEEPER_INTERVAL_MS=300000
SANDBOX_MAX_AGE_MS=1800000
```

**File: `package.json` (relevant scripts)**

```json
{
  "scripts": {
    "db:up": "docker compose up -d postgres && docker compose exec postgres pg_isready -U agent_platform --timeout=30",
    "db:down": "docker compose down",
    "db:reset": "docker compose down -v && docker compose up -d postgres",
    "db:migrate": "drizzle-kit push",
    "db:studio": "drizzle-kit studio",
    "sandbox:build": "docker build -t agent-platform/sandbox:latest docker/sandbox/",
    "dev": "bun run --watch src/api/server.ts",
    "start": "bun run src/api/server.ts"
  }
}
```

Startup sequence:

```bash
# First time setup
cp .env.example .env           # fill in API keys for your providers
bun install
bun run db:up                  # starts PostgreSQL, waits for healthy
bun run db:migrate             # pushes schema to database
bun run dev                    # starts Hono dev server with hot reload
```

---

## Project Structure

```
src/
├── providers/
│   ├── types.ts                     # LLMProvider interface, streaming types, compaction types
│   ├── provider-registry.ts         # Registry of available providers
│   ├── anthropic.ts                 # Anthropic Claude (Messages API)
│   ├── openai.ts                    # OpenAI (Responses API) with native compaction
│   └── gemini.ts                    # Google Gemini (Interactions API)
├── runtime/
│   ├── registry/
│   │   ├── agent-registry.ts        # CRUD for agent definitions
│   │   ├── agent-discovery.ts       # Search over registered agents
│   │   ├── skill-registry.ts        # CRUD for skill definitions
│   │   └── types.ts                 # AgentDefinition, SkillDefinition, etc.
│   ├── execution/
│   │   ├── agent-executor.ts        # The core agentic loop
│   │   ├── durable-executor.ts      # Durable execution: checkpoint/resume
│   │   ├── prompt-composer.ts       # Composes system prompt from agent def + skills
│   │   ├── compaction/              # Pluggable compaction strategies
│   │   │   ├── types.ts             # CompactionStrategy interface
│   │   │   ├── native-strategy.ts   # Delegates to provider (OpenAI /responses/compact)
│   │   │   ├── llm-strategy.ts      # LLM-based compaction (Anthropic fallback)
│   │   │   └── index.ts             # Factory: createCompactionStrategy()
│   │   ├── event-bus/               # Pluggable real-time event fan-out
│   │   │   ├── types.ts             # EventBus interface, IndexedAgentEvent
│   │   │   ├── in-memory.ts         # InMemoryEventBus (local dev / single instance)
│   │   │   └── index.ts             # Factory: createEventBus()
│   │   ├── user-message-queue.ts    # Async queue for mid-turn user messages
│   │   ├── tool-executor.ts         # Tool dispatch with permission guards
│   │   └── types.ts                 # ExecutionContext, AgentInstance, etc.
│   ├── sandbox/
│   │   ├── types.ts                 # CodeSandbox, SandboxProvider, SandboxConfig
│   │   ├── docker-provider.ts       # Docker Engine API sandbox implementation
│   │   ├── code-execute-tool.ts     # Built-in code_execute tool factory
│   │   ├── sandbox-manager.ts       # Lifecycle: create, get, destroy, cleanup
│   │   └── index.ts                 # Factory: createSandboxProvider()
│   ├── workflow/
│   │   ├── workflow-engine.ts       # Interprets user-defined workflows
│   │   ├── workflow-registry.ts     # CRUD for workflow definitions
│   │   ├── workflow-runner.ts       # Runs a workflow instance step by step
│   │   └── types.ts                 # WorkflowDefinition, WorkflowStep, etc.
│   ├── policy/
│   │   ├── policy-engine.ts         # Permission evaluation
│   │   ├── permission-resolver.ts   # Computes effective permissions
│   │   └── types.ts                 # Permission, Policy, DataClassification
│   ├── observability/
│   │   ├── audit-logger.ts          # Structured event logging
│   │   ├── execution-tracer.ts      # Trace tree across platform-agent → sub-agents
│   │   └── types.ts                 # ExecutionEvent, TraceNode
│   └── index.ts                     # Runtime facade
├── platform-agent/
│   ├── platform-agent.ts            # The platform agent — singleton, elevated
│   ├── platform-tools.ts            # discover_agents, delegate_task, etc.
│   └── platform-prompt.ts           # System prompt
├── agents/
│   ├── base-agent-loop.ts           # Reusable agentic loop (AsyncGenerator)
│   └── examples/
│       ├── echo-agent.ts            # Minimal agent for testing
│       └── compliance-agent.ts      # Example domain agent
├── shared/
│   ├── message-utils.ts             # Message building/parsing helpers
│   ├── schemas.ts                   # Shared Zod schemas
│   └── errors.ts                    # Custom error types
├── db/
│   ├── schema.ts                    # Drizzle schema definitions
│   ├── client.ts                    # Database client + connection pool
│   ├── init/
│   │   └── 001-schema.sql           # Initial SQL schema (Docker auto-run)
│   └── migrations/                  # Drizzle migrations
└── api/
    ├── server.ts                    # Hono server setup
    ├── routes/
    │   ├── agents.ts                # CRUD for agent definitions
    │   ├── skills.ts                # CRUD for skill definitions
    │   ├── execute.ts               # Execute agent / submit request (SSE streaming)
    │   ├── workflows.ts             # CRUD and execute workflows
    │   ├── executions.ts            # Execution status, history, traces
    │   └── admin.ts                 # Platform admin endpoints
    └── middleware/
        ├── auth.ts                  # Authentication
        ├── tenant.ts                # Tenant context extraction
        └── error-handler.ts         # Global error handling
docker/
└── sandbox/
    └── Dockerfile                   # Base sandbox image (Python 3.12, Node.js, common packages)
```

---

## Implementation Order

Build in this exact order. Each phase should be fully working and testable before moving to the next.

### Phase 1: Project Scaffolding and Database

Set up the project, database connection, and schema.

**Dependencies to install:**

```bash
bun init -y
bun add hono @hono/zod-validator @anthropic-ai/sdk openai @google/genai drizzle-orm postgres zod pino
bun add -D drizzle-kit @types/bun
```

**File: `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "esModuleInterop": true,
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "types": ["bun-types"]
  },
  "include": ["src/**/*"]
}
```

**File: `drizzle.config.ts`**

```typescript
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

**File: `src/db/client.ts`**

```typescript
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const connectionString = process.env.DATABASE_URL!;
const client = postgres(connectionString, { max: 20 });
export const db = drizzle(client, { schema });
```

**File: `src/db/schema.ts`**

Define all tables using Drizzle's type-safe schema builder:

```typescript
import {
  pgTable, uuid, text, timestamp, jsonb, integer, boolean, index, uniqueIndex,
} from 'drizzle-orm/pg-core';

// --- Skill Definitions ---

export const skillDefinitions = pgTable('skill_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  // The primary instructions — markdown content, equivalent to SKILL.md body.
  // This is always injected into the agent's system prompt when the skill is referenced.
  instructions: text('instructions').notNull(),
  // Optional structured resources: reference data, templates, examples.
  // Stored as a JSON array of { name, content, contentType } objects.
  // These are appended to the instructions in the system prompt.
  resources: jsonb('resources').notNull().default([]),
  // Tags for categorization and search
  tags: text('tags').array().notNull().default([]),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_skill_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_skill_defs_tenant').on(table.tenantId, table.status),
]);

// --- Agent ↔ Skill References (join table) ---

export const agentSkillRefs = pgTable('agent_skill_refs', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentDefinitionId: uuid('agent_definition_id').notNull().references(() => agentDefinitions.id, { onDelete: 'cascade' }),
  skillDefinitionId: uuid('skill_definition_id').notNull().references(() => skillDefinitions.id),
  // Controls the order skills are injected into the system prompt.
  // Lower priority = earlier in the prompt = more prominent.
  priority: integer('priority').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('uq_agent_skill').on(table.agentDefinitionId, table.skillDefinitionId),
  index('idx_agent_skill_agent').on(table.agentDefinitionId),
]);

// --- Agent Definitions ---

export const agentDefinitions = pgTable('agent_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  capabilities: text('capabilities').array().notNull().default([]),
  // Base system prompt — the agent's core identity and behavioral instructions.
  // At execution time, this is composed with all referenced skill instructions
  // by the prompt-composer to produce the final system prompt.
  systemPrompt: text('system_prompt').notNull(),
  // LLM provider identifier (e.g. 'anthropic', 'openai'). References a registered provider.
  providerId: text('provider_id').notNull().default('anthropic'),
  // Model identifier (e.g. 'claude-sonnet-4-20250514', 'gpt-4o'). Provider-specific.
  model: text('model').notNull().default('claude-sonnet-4-20250514'),
  inputSchema: jsonb('input_schema'),
  outputSchema: jsonb('output_schema'),
  requiredPermissions: text('required_permissions').array().notNull().default([]),
  maxIterations: integer('max_iterations').notNull().default(10),
  maxTokenBudget: integer('max_token_budget').notNull().default(100000),
  timeoutMs: integer('timeout_ms').notNull().default(300000),
  dataClassification: text('data_classification').notNull().default('internal'),
  // Optional sandbox configuration for agents that need code execution.
  // When set, the runtime provisions a sandboxed environment and registers
  // the built-in `code_execute` tool automatically.
  // Example: { enabled: true, memoryMB: 512, networkEnabled: false, baseImage: 'python:3.12-slim' }
  sandboxConfig: jsonb('sandbox_config'),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_agent_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_agent_defs_tenant').on(table.tenantId, table.status),
]);

// --- Tool Definitions ---
// Tools are shared, versioned, tenant-scoped. Two execution types:
//   'builtin' — maps to a code-level handler via config.builtinId
//   'http'    — the platform makes an HTTP request per config (url, method, headers, etc.)

export const toolDefinitions = pgTable('tool_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  inputSchema: jsonb('input_schema').notNull(),
  type: text('type').notNull().default('http'),
  // For 'builtin': { builtinId: 'search_docs' }
  // For 'http': { url, method, headers, bodyTemplate, responseMapping, timeoutMs }
  config: jsonb('config').notNull().default({}),
  requiredPermissions: text('required_permissions').array().notNull().default([]),
  timeoutMs: integer('timeout_ms').notNull().default(30000),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_tools_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_tools_tenant_status').on(table.tenantId, table.status),
]);

// --- Agent ↔ Tool Join Table ---

export const agentToolRefs = pgTable('agent_tool_refs', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentDefinitionId: uuid('agent_definition_id').notNull().references(() => agentDefinitions.id, { onDelete: 'cascade' }),
  toolDefinitionId: uuid('tool_definition_id').notNull().references(() => toolDefinitions.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('uq_agent_tool').on(table.agentDefinitionId, table.toolDefinitionId),
  index('idx_agent_tools_agent').on(table.agentDefinitionId),
]);

// --- Agent Executions ---

export const agentExecutions = pgTable('agent_executions', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentDefinitionId: uuid('agent_definition_id').notNull().references(() => agentDefinitions.id),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  parentExecutionId: uuid('parent_execution_id'),
  status: text('status').notNull().default('pending'),
  input: jsonb('input').notNull(),
  output: jsonb('output'),
  // Conversation messages are stored as a checkpoint for resume
  messages: jsonb('messages'),
  currentIteration: integer('current_iteration').notNull().default(0),
  totalInputTokens: integer('total_input_tokens').notNull().default(0),
  totalOutputTokens: integer('total_output_tokens').notNull().default(0),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  metadata: jsonb('metadata').default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_executions_tenant').on(table.tenantId, table.status),
  index('idx_executions_parent').on(table.parentExecutionId),
  index('idx_executions_agent').on(table.agentDefinitionId),
]);

// --- Execution Events (Audit Trail) ---

export const executionEvents = pgTable('execution_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  executionId: uuid('execution_id').notNull().references(() => agentExecutions.id),
  // Monotonic sequence number within an execution. Assigned by the background task.
  // Used for SSE Last-Event-ID reconnection and two-phase subscribe ordering.
  eventIndex: integer('event_index').notNull(),
  parentExecutionId: uuid('parent_execution_id'),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  eventType: text('event_type').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_events_execution').on(table.executionId, table.createdAt),
  // Unique index ensures monotonic ordering per execution and enables efficient
  // catch-up queries: WHERE execution_id = $1 AND event_index > $2 ORDER BY event_index
  uniqueIndex('uq_events_execution_index').on(table.executionId, table.eventIndex),
]);

// --- Workflow Definitions (User-Defined) ---

export const workflowDefinitions = pgTable('workflow_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  // The workflow graph — an array of steps with dependencies
  steps: jsonb('steps').notNull(),
  // Trigger configuration: manual, scheduled, event-driven
  trigger: jsonb('trigger').notNull().default({ type: 'manual' }),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_workflow_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_workflow_defs_tenant').on(table.tenantId, table.status),
]);

// --- Workflow Executions ---

export const workflowExecutions = pgTable('workflow_executions', {
  id: uuid('id').primaryKey().defaultRandom(),
  workflowDefinitionId: uuid('workflow_definition_id').notNull().references(() => workflowDefinitions.id),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  status: text('status').notNull().default('pending'),
  // Tracks which steps have completed, which are running, which are pending
  stepStates: jsonb('step_states').notNull().default({}),
  // Accumulated outputs from completed steps, keyed by step ID
  stepOutputs: jsonb('step_outputs').notNull().default({}),
  input: jsonb('input').notNull(),
  output: jsonb('output'),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_workflow_exec_tenant').on(table.tenantId, table.status),
]);
```

**File: `src/db/init/001-schema.sql`**

This file is auto-run by Docker on first start. Generate it from the Drizzle schema using `drizzle-kit generate`, or write the raw SQL equivalent of the Drizzle schema above. This ensures the database is ready immediately when the container starts.

**File: `src/api/server.ts`**

Minimal Hono server to verify the stack works:

```typescript
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import pino from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const app = new Hono();

app.use('*', logger());

app.get('/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

const port = parseInt(process.env.PORT ?? '3000', 10);
log.info(`Starting server on port ${port}`);

export default {
  port,
  fetch: app.fetch,
};
export { app, log };
```

**Verification**: Run `bun run db:up`, `bun run db:migrate`, `bun run dev`, and confirm `GET /health` returns 200.

---

### Phase 2: LLM Provider Abstraction and Core Agentic Loop

Build the provider-agnostic LLM layer and the foundational agentic loop that all agents use.

**Provider API Reference:**

| Capability | Anthropic (Messages API) | OpenAI (Responses API) | Google Gemini (Interactions API) |
|---|---|---|---|
| **Endpoint** | `POST /v1/messages` | `POST /v1/responses` | `POST /v1beta/interactions` |
| **Message format** | Strict user/assistant alternation, content blocks | Flat `input` array with typed items | `contents` array with role/parts |
| **Stateful mode** | None (stateless only) | `previous_response_id` | `previous_interaction_id` |
| **Streaming** | SSE events | SSE events | SSE with `event_type: content.delta` |
| **Reasoning traces** | `thinking` blocks (plaintext, included in response) | `reasoning` items with `encrypted_content` (opaque) | `thought` blocks with `signature` (opaque) |
| **Native compaction** | None | `/v1/responses/compact` → `type=compaction` item | Auto-compact in-stream (stateful mode) |
| **Prompt caching** | `cache_control` breakpoints (explicit) | Automatic prefix matching | Automatic context caching |
| **Tool calling** | `tool_use` / `tool_result` content blocks | `function_call` / `function_call_output` items | Function calling with `functionCall`/`functionResponse` |
| **System prompt** | Separate `system` parameter | `instructions` field | `system_instruction` field |

**Design decision**: We use stateless mode for all providers (sending full conversation history each request) to keep the runtime fully stateless, support Zero Data Retention, and make checkpoint/resume straightforward. The tradeoff is quadratic JSON payload growth, which prompt caching mitigates at the inference level.

**Rate limiting**: The platform does NOT implement its own LLM rate limiting. Each provider enforces rate limits at the API key level. When a provider returns a rate limit error (HTTP 429), the provider implementation should surface it as a retryable error with the `retry-after` header value. The agent loop retries with exponential backoff (max 3 attempts). If exhausted, the execution fails with a clear error. For multi-tenant deployments where tenants bring their own API keys, rate limits are naturally isolated per tenant. For shared API keys, configure provider-side rate limits (e.g., Anthropic usage tiers, OpenAI rate limit settings) rather than building application-level throttling.

**File: `src/providers/types.ts`**

The platform uses a normalized message format internally. Provider implementations translate to/from their SDK-specific formats.

```typescript
// --- Normalized message types (provider-agnostic) ---

interface Message {
  role: 'user' | 'assistant';
  content: ContentBlock[] | string;
}

type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; toolUseId: string; content: string; isError?: boolean }
  | { type: 'reasoning'; summary?: string; opaqueData?: string };

// Extracted tool_use block — used by the agent loop, tool executor, and event types.
// Same shape as the tool_use ContentBlock but as a standalone type for convenience.
interface ToolUse {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

// Runtime tool result — returned by onToolCall, may include requiresApproval flag.
interface ToolResult {
  toolUseId: string;
  content: string;
  isError?: boolean;
  requiresApproval?: boolean;  // triggers execution pause (Phase 7)
}
  //   ^^^^^^^^^^^^^^^^
  //   Reasoning / thinking trace. Provider-specific behavior:
  //   - Anthropic: `thinking` blocks with plaintext summary (no opaque data).
  //   - OpenAI: reasoning with encrypted `encrypted_content` in opaqueData.
  //     The client cannot read it but MUST include it in subsequent requests
  //     for the model to continue reasoning coherently and for prompt caching.
  //   - Gemini: `thought` blocks with `signature` in opaqueData.
  //
  //   The agent loop preserves these verbatim across iterations. They are
  //   critical for prompt caching (prefix must remain identical) and for
  //   model continuity after compaction.

interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>; // JSON Schema
}

// --- Streaming event types ---

type StreamEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'reasoning_delta'; text: string }        // reasoning/thinking token
  | { type: 'tool_use_start'; id: string; name: string }
  | { type: 'tool_input_delta'; id: string; input: string }
  | { type: 'tool_use_end'; id: string }
  | { type: 'message_start'; messageId: string }
  | { type: 'message_end'; usage: TokenUsage; stopReason: string; cacheHit?: boolean }
  | { type: 'error'; error: string };

interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens?: number;   // tokens served from prompt cache
  cacheCreationInputTokens?: number; // tokens written to prompt cache
}

// --- Provider interface ---

interface LLMProvider {
  readonly id: string;            // e.g. 'anthropic', 'openai', 'gemini'
  readonly displayName: string;

  /**
   * Returns the context window size (in tokens) for a given model.
   * Used by the compaction strategy to determine when to trigger compaction.
   * Examples: claude-sonnet-4 → 200000, gpt-4o → 128000, gemini-2.5-flash → 1048576
   */
  getContextWindowSize(model: string): number;

  /**
   * Non-streaming completion. Returns the full response at once.
   * Used internally by the compactor and for simple one-shot calls.
   */
  complete(params: CompletionParams): Promise<CompletionResult>;

  /**
   * Streaming completion. Yields events as they arrive from the provider.
   * The agent loop consumes these, re-emits them to the caller, and
   * accumulates the full response for tool dispatch.
   */
  stream(params: CompletionParams): AsyncGenerator<StreamEvent>;

  /**
   * Native compaction support. Returns null if the provider doesn't
   * support server-side compaction (falls back to LLM-based compaction).
   * OpenAI: uses /responses/compact endpoint.
   * Gemini: uses auto-compact with interaction IDs.
   * Anthropic: returns null (no native compaction).
   */
  compact?(params: ProviderCompactionParams): Promise<CompactedConversation | null>;
}

interface CompletionParams {
  model: string;
  system: string;
  messages: Message[];
  tools?: ToolDefinition[];
  maxTokens?: number;
  // Provider-specific: enable reasoning/thinking for models that support it.
  // Anthropic: { type: 'enabled', budgetTokens: N }
  // OpenAI: inferred from model (o-series)
  // Gemini: enabled by default on thinking models
  reasoning?: { type: 'enabled'; budgetTokens?: number } | { type: 'disabled' };
}

interface CompletionResult {
  content: ContentBlock[];
  usage: TokenUsage;
  stopReason: string;
}

// --- Compaction types ---

// Provider-level params — the provider is `this`, so no provider field needed.
// preserveLastN is handled by the CompactionStrategy wrapper.
interface ProviderCompactionParams {
  messages: Message[];
  model: string;
  systemPrompt: string;
}

interface CompactedConversation {
  // Compacted messages that replace the original conversation.
  // May include opaque provider-specific blocks (encrypted reasoning, etc.)
  messages: Message[];
  // Estimated token count after compaction
  tokenCount: number;
}
```

**File: `src/providers/anthropic.ts`**

Anthropic Claude implementation:

```typescript
import Anthropic from '@anthropic-ai/sdk';
import type { LLMProvider, CompletionParams, CompletionResult, StreamEvent } from './types';

export class AnthropicProvider implements LLMProvider {
  readonly id = 'anthropic';
  readonly displayName = 'Anthropic Claude';
  private client: Anthropic;

  constructor(apiKey?: string) {
    this.client = new Anthropic({ apiKey: apiKey ?? process.env.ANTHROPIC_API_KEY });
  }

  async complete(params: CompletionParams): Promise<CompletionResult> {
    // Translate normalized messages → Anthropic format
    // Call client.messages.create({ stream: false, ... })
    // Translate response → normalized CompletionResult
    // Retry with exponential backoff on 429/529, max 3 retries
  }

  async *stream(params: CompletionParams): AsyncGenerator<StreamEvent> {
    const stream = this.client.messages.stream({
      model: params.model,
      max_tokens: params.maxTokens ?? 8192,
      system: params.system,
      messages: /* translate to Anthropic format */,
      tools: /* translate to Anthropic format */,
    });

    // Anthropic SDK emits events: message_start, content_block_start,
    // content_block_delta (text_delta | input_json_delta), content_block_stop,
    // message_delta (stop_reason, usage), message_stop.
    //
    // Translate each to our normalized StreamEvent type.
    for await (const event of stream) {
      // yield normalized StreamEvent for each SDK event
    }
  }
}
```

**File: `src/providers/openai.ts`**

OpenAI implementation using the Responses API:

```typescript
import OpenAI from 'openai';
import type { LLMProvider, CompletionParams, CompletionResult, StreamEvent, ProviderCompactionParams, CompactedConversation } from './types';

export class OpenAIProvider implements LLMProvider {
  readonly id = 'openai';
  readonly displayName = 'OpenAI';
  private client: OpenAI;

  constructor(apiKey?: string) {
    this.client = new OpenAI({ apiKey: apiKey ?? process.env.OPENAI_API_KEY });
  }

  async complete(params: CompletionParams): Promise<CompletionResult> {
    // Uses the Responses API: POST /v1/responses
    // Translate normalized messages → Responses API `input` array format:
    // - System prompt → `instructions` field
    // - Messages → flat `input` items with type: 'message', role, content
    // - Tool calls → type: 'function_call' items
    // - Tool results → type: 'function_call_output' items
    // - Reasoning blocks → type: 'reasoning' items with encrypted_content
    //
    // CRITICAL: reasoning blocks with encrypted_content MUST be passed back
    // verbatim for prompt caching and model continuity.
  }

  async *stream(params: CompletionParams): AsyncGenerator<StreamEvent> {
    // POST /v1/responses with streaming — returns SSE events.
    // Events: response.reasoning_summary_text.delta, response.output_text.delta,
    //         response.output_item.added (function_call), response.completed
    //
    // Translate each to our normalized StreamEvent type.
    // Accumulate reasoning items with encrypted_content into ContentBlock[].
  }

  async compact(params: ProviderCompactionParams): Promise<CompactedConversation | null> {
    // Uses OpenAI's /v1/responses/compact endpoint.
    // Sends the full input array → returns a compacted list of items
    // including a special type=compaction item with opaque encrypted_content.
    // This preserves the model's latent understanding at the representation level.
  }
}
```

**File: `src/providers/gemini.ts`**

Google Gemini implementation using the Interactions API.

> **Note**: The Interactions API is currently marked **experimental** and is only available via **Google AI** (`generativelanguage.googleapis.com`), **not** Vertex AI. The `@google/genai` SDK (v1.41.0+) supports it. If Google graduates this API to GA or extends it to Vertex AI, no code changes are needed — only the base URL may change. If Google deprecates it before GA, fall back to the standard `generateContent` / `streamGenerateContent` API and lose stateful interaction tracking (which we don't use anyway since we run stateless).

```typescript
import { GoogleGenAI } from '@google/genai';
import type { LLMProvider, CompletionParams, CompletionResult, StreamEvent } from './types';

export class GeminiProvider implements LLMProvider {
  readonly id = 'gemini';
  readonly displayName = 'Google Gemini';
  private client: GoogleGenAI;

  constructor(apiKey?: string) {
    this.client = new GoogleGenAI({ apiKey: apiKey ?? process.env.GEMINI_API_KEY });
  }

  async complete(params: CompletionParams): Promise<CompletionResult> {
    // Uses the Interactions API: POST /v1beta/interactions
    // Translate normalized messages → Interactions API format:
    // - System prompt → system_instruction field
    // - Messages → contents array with role/parts
    // - Tool calls → function calling format
    // - Thought blocks → type: 'thought' with signature (opaque)
    //
    // Thought blocks with signature MUST be preserved for caching.
    // Can use stateless mode (full history) or stateful (previous_interaction_id).
    // We use stateless for consistency with our provider-agnostic approach.
  }

  async *stream(params: CompletionParams): AsyncGenerator<StreamEvent> {
    // Interactions API with stream=true.
    // Events: content.delta with delta.type 'text' or 'thought'
    // Translate each to our normalized StreamEvent type.
    for await (const chunk of stream) {
      if (chunk.event_type === 'content.delta') {
        if (chunk.delta.type === 'text') {
          yield { type: 'text_delta', text: chunk.delta.text };
        } else if (chunk.delta.type === 'thought') {
          yield { type: 'reasoning_delta', text: chunk.delta.thought };
        }
      }
    }
  }

  // Gemini supports auto-compaction via interaction IDs, but
  // since we use stateless mode, we return null and fall back
  // to LLM-based compaction. Future: could use stateful mode
  // with previous_interaction_id for native compaction.
}
```

**File: `src/providers/provider-registry.ts`**

```typescript
import { AnthropicProvider } from './anthropic';
import { OpenAIProvider } from './openai';
import { GeminiProvider } from './gemini';
import type { LLMProvider } from './types';

class ProviderRegistry {
  private providers = new Map<string, LLMProvider>();

  register(provider: LLMProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(id: string): LLMProvider {
    const provider = this.providers.get(id);
    if (!provider) throw new Error(`Unknown LLM provider: ${id}`);
    return provider;
  }

  list(): Array<{ id: string; displayName: string }> {
    return [...this.providers.values()].map(p => ({
      id: p.id,
      displayName: p.displayName,
    }));
  }
}

// Singleton — initialized at startup
export const providerRegistry = new ProviderRegistry();

// Register built-in providers (only if API keys are configured)
if (process.env.ANTHROPIC_API_KEY) {
  providerRegistry.register(new AnthropicProvider());
}
if (process.env.OPENAI_API_KEY) {
  providerRegistry.register(new OpenAIProvider());
}
if (process.env.GEMINI_API_KEY) {
  providerRegistry.register(new GeminiProvider());
}
```

**File: `src/shared/message-utils.ts`**

```typescript
// Filter content blocks to tool_use type
function extractToolCalls(content: ContentBlock[]): ToolUseBlock[];

// Concatenate all text blocks into a single string
function extractTextContent(content: ContentBlock[]): string;

// Format tool results as a user message with tool_result content blocks
function buildToolResultMessage(results: ToolResult[]): Message;

// Rough token estimation (4 chars ≈ 1 token)
function estimateTokenCount(messages: Message[]): number;
```

**File: `src/agents/base-agent-loop.ts`**

The agent loop is an `AsyncGenerator` that yields streaming events to the caller while internally managing the tool-call loop. This gives the API layer (and any consumer) a live stream of the agent's reasoning and actions.

```typescript
interface AgentLoopConfig {
  executionId: string;            // assigned by the durable executor before starting the loop
  provider: LLMProvider;
  model: string;
  systemPrompt: string;
  tools: ToolDefinition[];
  messages: Message[];
  maxIterations: number;
  maxTokens?: number;
  reasoning?: { type: 'enabled'; budgetTokens?: number } | { type: 'disabled' };
  // Called for each tool invocation — this is where permission guards live
  onToolCall: (toolCall: ToolUse) => Promise<ToolResult>;
  // Called after each iteration — for audit logging and checkpointing
  onIteration?: (state: IterationState) => Promise<void>;
  // User message queue. Between iterations — after tool results
  // are processed and before the next LLM call — the loop checks this queue.
  // If messages exist, they are appended as user turns. The LLM sees them on
  // its next inference call and can adjust its plan accordingly.
  // This enables real-time steering without breaking message alternation.
  userMessageQueue?: UserMessageQueue;
}

// Async queue for user messages injected mid-turn.
// The caller (API layer) pushes messages; the agent loop drains between iterations.
interface UserMessageQueue {
  drain(): Promise<Message[]>;  // Returns all pending messages, clearing the queue
  isEmpty(): boolean;
}

// Events emitted by the agent loop to the caller
type AgentEvent =
  | { type: 'text_delta'; text: string }                         // streaming text token
  | { type: 'reasoning_delta'; text: string }                    // streaming reasoning token
  | { type: 'tool_call'; toolUse: ToolUse }                      // agent wants to call a tool
  | { type: 'tool_result'; toolUseId: string; result: string }   // tool returned a result
  | { type: 'user_message_injected'; messageCount: number }      // user messages queued mid-turn
  | { type: 'iteration_complete'; state: IterationState }        // one loop iteration done
  | { type: 'compaction'; beforeTokens: number; afterTokens: number } // conversation compacted
  | { type: 'done'; result: AgentLoopResult }                    // loop finished
  | { type: 'error'; error: string };                            // non-fatal error

interface IterationState {
  iteration: number;
  messages: Message[];
  tokenUsage: { input: number; output: number; cacheRead?: number; cacheCreation?: number };
  toolCalls: ToolUse[];
  toolResults: ToolResult[];
  done: boolean;
}

interface AgentLoopResult {
  executionId: string;
  messages: Message[];
  finalResponse: string;
  iterations: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalCacheCreationTokens: number;
}

/**
 * The core agentic loop. Yields AgentEvents as an async generator,
 * allowing callers to stream events in real-time while the loop manages
 * tool execution internally.
 *
 * Usage:
 *   for await (const event of runAgentLoop(config)) {
 *     if (event.type === 'text_delta') stream.write(event.text);
 *     if (event.type === 'done') return event.result;
 *   }
 */
async function* runAgentLoop(config: AgentLoopConfig): AsyncGenerator<AgentEvent> {
  let iteration = 0;
  let totalInput = 0;
  let totalOutput = 0;
  let totalCacheRead = 0;
  let totalCacheCreation = 0;
  const messages = [...config.messages];

  while (iteration < config.maxIterations) {
    iteration++;

    // --- Check user message queue ---
    // Between iterations, drain any user messages that arrived mid-turn.
    // These are injected as user turns before the next LLM call.
    // The LLM sees them and can adjust its plan accordingly.
    if (config.userMessageQueue && !config.userMessageQueue.isEmpty()) {
      const injected = await config.userMessageQueue.drain();
      for (const msg of injected) {
        messages.push(msg);
      }
      yield { type: 'user_message_injected', messageCount: injected.length };
    }

    // --- Stream one LLM completion ---
    const contentBlocks: ContentBlock[] = [];
    let usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
    let stopReason = '';

    // Accumulate content blocks while streaming individual events to caller
    for await (const event of config.provider.stream({
      model: config.model,
      system: config.systemPrompt,
      messages,
      tools: config.tools,
      maxTokens: config.maxTokens,
      reasoning: config.reasoning,
    })) {
      // Re-emit text deltas to caller for real-time streaming
      if (event.type === 'text_delta') {
        yield { type: 'text_delta', text: event.text };
      }
      // Re-emit reasoning deltas for UI display (thinking/reasoning traces)
      if (event.type === 'reasoning_delta') {
        yield { type: 'reasoning_delta', text: event.text };
      }
      // Accumulate into content blocks (implementation detail:
      // track current block, append deltas, finalize on block_end)
      // On message_end, capture usage and stopReason.
      // IMPORTANT: reasoning blocks (including opaque data) must be
      // preserved in contentBlocks for prompt caching continuity.
    }

    // Append assistant message with accumulated content blocks
    messages.push({ role: 'assistant', content: contentBlocks });
    totalInput += usage.inputTokens;
    totalOutput += usage.outputTokens;
    totalCacheRead += usage.cacheReadInputTokens ?? 0;
    totalCacheCreation += usage.cacheCreationInputTokens ?? 0;

    // --- Extract tool calls ---
    const toolCalls = extractToolCalls(contentBlocks);
    const done = toolCalls.length === 0;

    if (done) {
      const finalResponse = extractTextContent(contentBlocks);
      const result: AgentLoopResult = {
        messages, finalResponse, iterations: iteration,
        totalInputTokens: totalInput, totalOutputTokens: totalOutput,
        totalCacheReadTokens: totalCacheRead, totalCacheCreationTokens: totalCacheCreation,
      };
      if (config.onIteration) await config.onIteration({
        iteration, messages,
        tokenUsage: { input: totalInput, output: totalOutput, cacheRead: totalCacheRead, cacheCreation: totalCacheCreation },
        toolCalls: [], toolResults: [], done: true,
      });
      yield { type: 'done', result };
      return;
    }

    // --- Execute tool calls ---
    const toolResults: ToolResult[] = [];
    for (const toolCall of toolCalls) {
      yield { type: 'tool_call', toolUse: toolCall };
      try {
        const result = await config.onToolCall(toolCall);
        toolResults.push(result);
        yield { type: 'tool_result', toolUseId: toolCall.id, result: result.content };
      } catch (error) {
        const errorResult = { toolUseId: toolCall.id, content: String(error), isError: true };
        toolResults.push(errorResult);
        yield { type: 'tool_result', toolUseId: toolCall.id, result: String(error) };
      }
    }

    // Append tool results as user message
    messages.push(buildToolResultMessage(toolResults));

    // --- Checkpoint ---
    const iterationState: IterationState = {
      iteration, messages,
      tokenUsage: { input: totalInput, output: totalOutput, cacheRead: totalCacheRead, cacheCreation: totalCacheCreation },
      toolCalls, toolResults, done: false,
    };
    if (config.onIteration) await config.onIteration(iterationState);
    yield { type: 'iteration_complete', state: iterationState };
  }

  // Hit max iterations — force a final response
  messages.push({ role: 'user', content: 'You have reached your iteration limit. Produce your final response now.' });
  // One more streaming completion with no tools (forces text-only response)
  for await (const event of config.provider.stream({
    model: config.model, system: config.systemPrompt,
    messages, tools: [], maxTokens: config.maxTokens,
  })) {
    if (event.type === 'text_delta') yield { type: 'text_delta', text: event.text };
  }
  // ... accumulate final response, yield done event
}
```

**API streaming via SSE**: The execute endpoint converts `AgentEvent`s to Server-Sent Events using Hono's `streamSSE` helper:

```typescript
// In src/api/routes/execute.ts
import { streamSSE } from 'hono/streaming';

// Uses the shared pipeAgentEvents helper (defined in Phase 11) to convert
// AgentEvents to SSE with monotonic event IDs for reconnection support.
// See Phase 11 for the full pipeAgentEvents implementation.
execute.post('/stream', zValidator('json', executeSchema), (c) => {
  const { agentDefinitionId, input } = c.req.valid('json');

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => { /* execution continues in background */ });
    const { executionId } = await durableExecutor.start({ agentDefinitionId, input, context });
    await pipeAgentEvents(durableExecutor.subscribe(executionId), stream);
  });
});
```

Implementation requirements:

- The loop continues while the assistant response contains `tool_use` content blocks.
- Tool results are appended as a `user` turn with `tool_result` content blocks.
- Track cumulative token usage from each response, including cache metrics.
- `text_delta` events stream in real-time as the LLM generates tokens. Tool execution blocks internally but the text leading up to a tool call is already streamed.
- `reasoning_delta` events stream reasoning/thinking tokens. These should be displayed in the UI but are not part of the agent's "output" — they're the model's internal deliberation.
- Reasoning `ContentBlock`s (including opaque data like `encrypted_content` or `signature`) MUST be preserved in the assistant message exactly as received. This is critical for prompt caching — the old prompt must be an exact prefix of the new prompt.
- Call `onIteration` after each loop iteration. This hook is used by the durable executor (Phase 7) to checkpoint state to the database.
- **User message queue**: Between iterations — after tool results are appended but before the next LLM call — drain the `userMessageQueue`. If messages exist, append them as user turns. The LLM sees them on its next call and can adjust course. This enables real-time steering without breaking message alternation or interrupting tool execution. Emit `user_message_injected` events so the API layer can notify the client.
- Hard stop at `maxIterations`: append a system-injected user message telling the agent it has hit its iteration limit and must produce a final response, then do one more streaming completion with an empty `tools` array (forces text-only response).
- All errors from `onToolCall` should be caught and returned as tool results with `isError: true`. Never throw from tool execution — the agent should reason about failures.

**Prompt caching requirements**:

The prompt for each LLM call must form a stable, growing prefix to maximize cache hits. This is the single most important performance optimization for the agent loop — cache hits make inference linear rather than quadratic.

Rules:
1. **Static prefix**: System prompt + tool definitions must be identical across all iterations within a turn, and ideally across turns in a conversation. Never modify these mid-conversation.
2. **Tool ordering**: Tool definitions must be serialized in a deterministic order (alphabetical by name). Non-deterministic ordering causes cache misses.
3. **Append-only messages**: Never modify or reorder earlier messages. New content is always appended to the end.
4. **Reasoning blocks preserved verbatim**: Reasoning/thinking blocks from previous iterations must be included in subsequent requests exactly as received (including any opaque data), as they are part of the cached prefix.
5. **Mid-conversation config changes**: If the system prompt, tool list, or sandbox configuration changes mid-conversation, prefer appending a new developer/user message rather than modifying the system prompt. This preserves the existing prefix.
6. **Post-compaction**: After compaction, the prefix necessarily changes (unavoidable). But from the compacted state forward, maintain prefix stability.
7. **Observable**: Log `cacheReadInputTokens` and `cacheCreationInputTokens` from each response. Alert if cache hit ratio drops below threshold (indicates a bug breaking prefix stability).

**Testing**: Create `src/agents/examples/echo-agent.ts` that registers a single tool called `echo` which returns its input. Run the agent loop with a prompt like "Use the echo tool with the message 'hello', then report what you got back." Verify the loop executes exactly one tool call, streams the response text, and terminates with a `done` event.

---

### Phase 3: Tool Execution with Permission Guards

**File: `src/runtime/execution/types.ts`**

```typescript
interface ExecutionContext {
  executionId: string;
  tenantId: string;
  userId: string;
  permissions: Permission[];
  parentExecutionId?: string;
  budget: {
    maxIterations: number;
    maxTotalTokens: number;
    remainingTokens: number;
    timeoutMs: number;
  };
  metadata: Record<string, string>;
}

// Runtime tool definition — extends the provider-level ToolDefinition
// (from src/providers/types.ts) with handler, permissions, and timeout.
// The provider-level ToolDefinition (name, description, inputSchema) is what
// gets sent to the LLM. RuntimeToolDefinition adds the execution layer.
interface RuntimeToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;  // JSON Schema object
  handler: (
    input: Record<string, unknown>,
    context: ExecutionContext,
  ) => Promise<string>;
  requiredPermissions?: Permission[];
  timeoutMs?: number;
}

// Note: ToolResult and ToolUse are defined in src/providers/types.ts
// and shared across the provider and runtime layers.
```

**File: `src/runtime/execution/tool-executor.ts`**

```typescript
interface ToolExecutor {
  execute(
    toolName: string,
    toolInput: Record<string, unknown>,
    toolUseId: string,
    context: ExecutionContext,
    availableTools: RuntimeToolDefinition[],
  ): Promise<ToolResult>;
}
```

Implementation:

- Look up the tool by name from `availableTools`. If not found, return an error `ToolResult` (not an exception).
- Call the policy engine to check permissions. For now, stub the policy engine to always allow — Phase 8 implements the real one.
- Execute the tool's handler with a timeout wrapper (`Promise.race` with a timer). Default timeout: 30 seconds, overridden by `tool.timeoutMs`.
- Catch all errors and return them as `ToolResult` with `isError: true`.
- Log every tool execution via the audit logger (Phase 9).

---

### Phase 4: Agent Registry

**File: `src/runtime/registry/agent-registry.ts`**

CRUD operations using Drizzle ORM against the `agentDefinitions` table:

- `register(tenantId, definition): Promise<AgentDefinition>` — insert new agent definition.
- `get(id): Promise<AgentDefinition | null>` — fetch by ID.
- `update(id, updates): Promise<AgentDefinition>` — partial update.
- `list(tenantId, filters?): Promise<AgentDefinition[]>` — list with optional status/capability filtering.
- `setStatus(id, status): Promise<void>` — lifecycle transitions (draft → testing → active → deprecated). Validate transitions: only allow forward progression or active → deprecated.

**File: `src/runtime/registry/agent-discovery.ts`**

```typescript
interface AgentDiscovery {
  search(tenantId: string, query: {
    capability?: string;
    dataClassification?: string;
    status?: string;
  }): Promise<AgentDefinition[]>;
}
```

v1 implementation:

- Filter on `status` (exact match, default to `active`).
- Filter on `data_classification` (hierarchy: public < internal < confidential < restricted — return agents at or below the requested level).
- Filter on `capabilities` using PostgreSQL array overlap (`&&` operator) if the query capability matches any array element.
- Additionally, `ILIKE` search on `name` and `description` for the capability string.
- Leave a `// TODO: Replace with vector similarity search on embedded descriptions` comment for the future semantic search upgrade.

**File: `src/api/routes/agents.ts`**

Hono routes for agent management:

```typescript
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';

const agents = new Hono();

// POST /api/v1/agents — register new agent
agents.post('/', zValidator('json', createAgentSchema), async (c) => { ... });

// GET /api/v1/agents — list agents for tenant
agents.get('/', async (c) => { ... });

// GET /api/v1/agents/:id — get agent definition
agents.get('/:id', async (c) => { ... });

// PUT /api/v1/agents/:id — update agent
agents.put('/:id', zValidator('json', updateAgentSchema), async (c) => { ... });

// PATCH /api/v1/agents/:id/status — change lifecycle status
agents.patch('/:id/status', zValidator('json', statusChangeSchema), async (c) => { ... });

export default agents;
```

Define all Zod schemas in `src/shared/schemas.ts`. The `createAgentSchema` should validate: name, description, capabilities (string array), systemPrompt, providerId (string, defaults to 'anthropic'), model (string, defaults to provider's default), skillIds (optional string array of skill definition IDs), tools (array of tool definitions with JSON Schema inputSchemas), maxIterations, dataClassification, sandboxConfig (optional object: `{ enabled: boolean, memoryMB?, cpuShares?, diskMB?, networkEnabled?, baseImage?, setupCommands?, allowedLanguages?, defaultTimeoutSeconds?, maxTimeoutSeconds? }`). Validate that `providerId` references a registered provider at creation time. When `sandboxConfig.enabled` is true, the runtime automatically registers the `code_execute` built-in tool — no manual tool wiring required.

---

### Phase 5: Skill Registry

Skills are packages of domain knowledge that enrich agents. A Skill contains instructions (markdown), optional structured resources (reference data, templates, examples), and metadata. Skills are stored in the database and explicitly referenced by agent definitions.

**Relationship to Anthropic's Agent Skills standard**: This platform's Skill model is inspired by the [Agent Skills open standard](https://agentskills.io). The key difference: Anthropic's model uses dynamic discovery (the LLM scans available skills and decides which to load). This platform uses **explicit binding** — skills are declared dependencies of agent definitions, and the runtime always injects them. This eliminates the unreliability of LLM-driven skill selection.

**File: `src/runtime/registry/skill-registry.ts`**

CRUD operations against the `skillDefinitions` table:

- `create(tenantId, definition): Promise<SkillDefinition>` — create a new skill.
- `get(id): Promise<SkillDefinition | null>` — fetch by ID.
- `update(id, updates): Promise<SkillDefinition>` — partial update.
- `list(tenantId, filters?): Promise<SkillDefinition[]>` — list with optional status/tag filtering.
- `setStatus(id, status): Promise<void>` — lifecycle transitions (draft → active → deprecated).
- `getForAgent(agentDefinitionId): Promise<SkillDefinition[]>` — load all skills referenced by an agent, ordered by priority from the `agent_skill_refs` join table.

**File: `src/runtime/registry/types.ts`** (add to existing)

```typescript
interface SkillDefinition {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  // The core instructions — markdown. This is the "SKILL.md body" equivalent.
  instructions: string;
  // Optional structured resources bundled with the skill
  resources: SkillResource[];
  tags: string[];
  status: 'draft' | 'active' | 'deprecated';
  version: number;
}

interface SkillResource {
  name: string;             // e.g. "santa-cruz-county-2024-design-criteria.md"
  content: string;          // the resource content (text)
  contentType: string;      // e.g. "text/markdown", "application/json"
}
```

**Binding skills to agents**: When creating or updating an agent definition via the API, the caller passes a `skillIds` array. The API handler writes the corresponding rows to the `agent_skill_refs` join table. Example:

```
POST /api/v1/agents
{
  "name": "compliance-checker",
  "description": "Checks construction drawings against municipal design criteria",
  "systemPrompt": "You are a compliance checking agent. Review the provided drawings...",
  "providerId": "anthropic",
  "model": "claude-sonnet-4-20250514",
  "skillIds": [
    "uuid-of-santa-cruz-design-criteria-skill",
    "uuid-of-residential-building-codes-skill"
  ],
  "tools": [...],
  ...
}
```

**File: `src/api/routes/skills.ts`**

```typescript
const skills = new Hono();

// POST /api/v1/skills — create a new skill
skills.post('/', zValidator('json', createSkillSchema), async (c) => { ... });

// GET /api/v1/skills — list skills for tenant
skills.get('/', async (c) => { ... });

// GET /api/v1/skills/:id — get skill definition
skills.get('/:id', async (c) => { ... });

// PUT /api/v1/skills/:id — update skill
skills.put('/:id', zValidator('json', updateSkillSchema), async (c) => { ... });

// PATCH /api/v1/skills/:id/status — change lifecycle status
skills.patch('/:id/status', zValidator('json', statusChangeSchema), async (c) => { ... });

export default skills;
```

The `createSkillSchema` should validate: name, description, instructions (string, required), resources (optional array of `{ name, content, contentType }`), tags (string array).

---

### Phase 6: Prompt Composer

This is the bridge between agent definitions, skills, and the agentic loop. At execution time, the prompt composer builds the final system prompt by combining the agent's base prompt with all of its referenced skills.

**File: `src/runtime/execution/prompt-composer.ts`**

```typescript
interface PromptComposer {
  compose(agentDefinition: AgentDefinition, skills: SkillDefinition[]): string;
}
```

Implementation:

```typescript
function composeSystemPrompt(
  agentDefinition: AgentDefinition,
  skills: SkillDefinition[],
): string {
  const sections: string[] = [];

  // 1. Agent's base system prompt — always first
  sections.push(agentDefinition.systemPrompt);

  // 2. Skills — injected in priority order (lower priority number = earlier)
  if (skills.length > 0) {
    sections.push('\n---\n\n## Skills & Domain Knowledge\n');
    sections.push(
      'The following skills provide domain-specific knowledge and procedures. ' +
      'You MUST apply this knowledge when it is relevant to the task.\n'
    );

    for (const skill of skills) {
      sections.push(`### Skill: ${skill.name}\n`);
      sections.push(skill.instructions);

      // Append any bundled resources
      for (const resource of skill.resources) {
        sections.push(`\n#### Reference: ${resource.name}\n`);
        sections.push(resource.content);
      }

      sections.push(''); // blank line separator
    }
  }

  return sections.join('\n');
}
```

Key design decisions:

- **Skills are injected, not optional.** The phrasing "You MUST apply this knowledge" is intentional. Unlike Anthropic's dynamic discovery where the LLM can ignore a skill, these instructions are part of the system prompt and treated the same as the agent's core instructions.
- **Priority ordering matters.** Skills with lower priority numbers appear earlier in the prompt and are more prominent in the context window. If context gets tight, the compactor (Phase 12) can truncate lower-priority skill resources while preserving high-priority ones.
- **Resources are inlined.** For v1, skill resources are appended directly into the system prompt as text. This is simple and works well for reference data like design criteria documents, code templates, or ruleset definitions. For very large resources (100k+ tokens), a future enhancement would be to load them into a retrieval tool instead of the system prompt.

**Integration with the durable executor**: Update `DurableExecutor.start` (Phase 7) to use the prompt composer:

```typescript
// In DurableExecutor.start:
// 1. Load agent definition
const agentDef = await agentRegistry.get(agentDefinitionId);
// 2. Load referenced skills (already ordered by priority)
const skills = await skillRegistry.getForAgent(agentDefinitionId);
// 3. Compose the final system prompt
const systemPrompt = composeSystemPrompt(agentDef, skills);
// 4. Pass to runAgentLoop with the composed prompt
```

**Example**: A compliance-checking agent with two skills:

```
Base system prompt:
  "You are a compliance checking agent for construction projects.
   Review drawings against applicable design criteria and building codes.
   For each violation found, specify the rule, the element, and the remediation."

Skill 1 (priority 0): "Santa Cruz County 2024 Design Criteria"
  instructions: "When checking projects in Santa Cruz County, apply these criteria:
    - Minimum setback: 20ft from property line for residential...
    - Maximum lot coverage: 40% for R-1 zoning...
    [full design criteria document]"

Skill 2 (priority 1): "California Residential Building Code 2024"
  instructions: "Apply Title 24 requirements for all residential projects:
    - Energy compliance: must meet CEC standards...
    [full code reference]"
```

The composed prompt gives the agent its behavioral instructions (what to do) PLUS the domain knowledge (how to do it) in a single, deterministic system prompt. The agent can't ignore the skills — they're as authoritative as the base prompt.

---

### Phase 7: Durable Execution (Checkpoint/Resume)

This replaces Inngest. The core idea: after each iteration of the agentic loop, checkpoint the full state to PostgreSQL. If the process dies, a separate poller or the next API call picks up where it left off. If the agent is waiting for human approval, the execution is paused and resumed when the approval event arrives.

**File: `src/runtime/execution/durable-executor.ts`**

```typescript
interface DurableExecutor {
  // Start a new execution from a registered agent definition.
  // Loads the agent def, resolves provider, composes prompt, spawns background task.
  // Returns immediately with the execution ID. The caller subscribes separately.
  start(params: {
    agentDefinitionId: string;
    input: string;
    context: ExecutionContext;
  }): Promise<{ executionId: string }>;

  // Start a new execution with pre-built config (no agent definition lookup).
  // Used by the platform agent and other code-level agents that are not stored
  // in the database. The caller provides the full AgentLoopConfig directly.
  // The execution record uses the provided agentDefinitionId (e.g. '__platform__').
  startCustom(params: {
    agentDefinitionId: string;  // sentinel like '__platform__'
    provider: LLMProvider;
    model: string;
    systemPrompt: string;
    tools: ToolDefinition[];
    input: string;
    context: ExecutionContext;
    maxIterations?: number;
    onToolCall: (toolCall: ToolUse) => Promise<ToolResult>;
  }): Promise<{ executionId: string }>;

  // Subscribe to an execution's event stream. Two-phase:
  // 1. Catch-up: reads missed events from DB (works cross-instance)
  // 2. Real-time: switches to EventBus for live events (deduplicates overlap)
  // If the execution is already complete, yields all DB events then returns.
  subscribe(executionId: string, fromEventId?: number): AsyncGenerator<IndexedAgentEvent>;

  // Resume a paused or interrupted execution from its last checkpoint.
  // Spawns a new background task from the checkpoint. Subscribe separately.
  resume(executionId: string): Promise<{ executionId: string }>;

  // Handle an external event (e.g., human approval) that unblocks a paused execution
  handleEvent(executionId: string, event: ExternalEvent): Promise<void>;
}

interface ExternalEvent {
  type: 'approval';
  approved: boolean;
  feedback?: string;
}
```

**File: `src/runtime/execution/event-bus/types.ts`**

The `EventBus` decouples event production (background tasks) from event consumption (SSE endpoints). The DB (`execution_events` table) is always the durable store. The EventBus handles real-time fan-out only — it is not a source of truth.

```typescript
/**
 * An AgentEvent with a monotonic event ID assigned by the background task.
 * The eventId is used for SSE Last-Event-ID reconnection and DB ordering.
 */
interface IndexedAgentEvent {
  eventId: number;
  executionId: string;
  event: AgentEvent;
}

/**
 * Pluggable real-time event fan-out. The DB is the durable store —
 * the EventBus only handles live delivery to connected subscribers.
 *
 * Implementations:
 * - InMemoryEventBus: local dev / single instance
 * - RedisEventBus: Redis pub/sub per execution channel
 * - SQSEventBus / GCPPubSubEventBus: cloud-native fan-out
 */
interface EventBus {
  /**
   * Publish an event to all current subscribers of this execution.
   * Called by the background task for each AgentEvent yielded by the loop.
   * Also writes the event to the execution_events table (durable store).
   */
  publish(event: IndexedAgentEvent): Promise<void>;

  /**
   * Subscribe to real-time events for an execution.
   * Only delivers events published AFTER subscribing — for catch-up
   * (missed events during disconnect), the caller reads from the DB first.
   */
  subscribe(executionId: string): AsyncGenerator<IndexedAgentEvent>;
}
```

**File: `src/runtime/execution/event-bus/in-memory.ts`**

```typescript
/**
 * In-memory EventBus for local dev and single-instance deployments.
 * Uses a Map of execution ID → Set of subscriber callbacks.
 */
export class InMemoryEventBus implements EventBus {
  private subscribers = new Map<string, Set<(event: IndexedAgentEvent) => void>>();

  async publish(event: IndexedAgentEvent): Promise<void> {
    const subs = this.subscribers.get(event.executionId);
    if (subs) {
      for (const cb of subs) cb(event);
    }
  }

  async *subscribe(executionId: string): AsyncGenerator<IndexedAgentEvent> {
    // Create a queue that the publish callback pushes into
    const queue: IndexedAgentEvent[] = [];
    let resolve: (() => void) | null = null;

    const cb = (event: IndexedAgentEvent) => {
      queue.push(event);
      if (resolve) { resolve(); resolve = null; }
    };

    if (!this.subscribers.has(executionId)) {
      this.subscribers.set(executionId, new Set());
    }
    this.subscribers.get(executionId)!.add(cb);

    try {
      while (true) {
        if (queue.length > 0) {
          const event = queue.shift()!;
          yield event;
          if (event.event.type === 'done') return;
        } else {
          await new Promise<void>(r => { resolve = r; });
        }
      }
    } finally {
      this.subscribers.get(executionId)?.delete(cb);
    }
  }
}
```

**File: `src/runtime/execution/event-bus/index.ts`**

```typescript
export function createEventBus(): EventBus {
  // v1: in-memory. Swap for RedisEventBus, SQSEventBus, etc. based on config.
  return new InMemoryEventBus();
}
```

---

**DurableExecutor implementation details:**

Implementation of `start`:

1. Load the agent definition from the registry.
2. Resolve the LLM provider via `providerRegistry.get(agentDef.providerId)`.
3. Load the agent's referenced skills via `skillRegistry.getForAgent(agentDefinitionId)`.
4. Compose the final system prompt via `composeSystemPrompt(agentDef, skills)`.
5. Create an `agent_executions` record with status `running`.
6. Build the initial messages array: `[{ role: 'user', content: input }]`.
7. Spawn a background task (fire-and-forget) that:
   a. Calls `runAgentLoop` from Phase 2, passing the resolved provider, model from agent definition, composed system prompt, and an `onIteration` callback that:
      - Updates the `agent_executions` row with current `messages`, `currentIteration`, token counts.
      - Checks if any tool result has `requiresApproval: true`. If so:
        - Update execution status to `waiting_for_approval`, set `pausedAt`.
        - Throw a `ExecutionPausedError` (a custom error type) to break out of the loop cleanly.
   b. For each `AgentEvent` yielded by the loop, assigns a monotonic event ID, writes it to the `execution_events` table (durable store), and publishes it via `eventBus.publish()` (real-time fan-out).
   c. When the loop completes (or is paused), updates the execution record with final state.
8. Return `{ executionId }` immediately (the background task runs independently).

**Background task lifecycle**: The background task **always runs to completion** regardless of whether any SSE clients are connected. If a client disconnects mid-stream, the agent keeps executing — the task is the source of truth, not the SSE connection. For crash recovery, full conversation state is checkpointed to the DB via `onIteration`, so executions can be resumed even if the process restarts.

**Extensibility: separate worker infrastructure.** The `DurableExecutor` interface does not prescribe _where_ the background task runs. The v1 implementation spawns a fire-and-forget async task in the same process as the API server. But because all coordination happens through the DB (checkpoints, `execution_events`) and the `EventBus` (real-time fan-out), the background task can run anywhere:

- **Same-process** (v1): `start()` spawns an async task locally. Simplest — no extra infrastructure.
- **Job queue**: `start()` writes the execution record and enqueues a job (BullMQ, AWS SQS, GCP Cloud Tasks, etc.). A separate worker pool picks up jobs and runs agent loops. Workers publish events via the shared `EventBus` and write to the same DB.
- **Dedicated agent runners**: Specialized containers/VMs with GPU access, higher memory limits, or different security boundaries. Same pattern — read execution params from DB, run the loop, publish events.

The `subscribe()` two-phase approach (DB catch-up → EventBus real-time) works identically regardless of where the background task executed, because neither phase depends on co-location with the producer. This means you can scale API servers and agent workers independently.

Implementation of `subscribe` (two-phase: DB catch-up → EventBus real-time):

1. Subscribe to the EventBus for real-time events first (so nothing is missed during catch-up).
2. **Catch-up phase**: Query `execution_events` table for this execution where `eventId > fromEventId`. Yield each as an `IndexedAgentEvent`. This covers all events missed during disconnect, even across different server instances.
3. **Transition**: Note the highest `eventId` seen during catch-up.
4. **Real-time phase**: Consume from the EventBus subscription. Deduplicate by skipping any event with `eventId` <= the highest seen (overlap between DB query and real-time stream).
5. When a `done` event is received, return.
6. If the execution is already complete (no EventBus activity), the catch-up phase returns all events and the generator completes.

This two-phase approach means `subscribe` works correctly whether the caller is on the same instance (EventBus delivers in real-time) or a different instance (DB catch-up covers the gap, and if the execution is still running on another instance, the EventBus implementation — Redis, SQS, etc. — delivers cross-instance events).

Implementation of `resume`:

1. **Acquire exclusive lock**: Use `SELECT ... WHERE id = $1 AND status IN ('waiting_for_approval', 'interrupted') FOR UPDATE SKIP LOCKED` to atomically claim the execution. If the row is already locked (another caller is resuming it) or status doesn't match, return an error. This prevents duplicate background tasks from concurrent `resume()` calls.
2. Update status to `running` within the same transaction.
3. Load the agent definition and its referenced skills.
4. Resolve the LLM provider via `providerRegistry.get(agentDef.providerId)`.
5. Recompose the system prompt via `composeSystemPrompt(agentDef, skills)`.
6. Reconstruct `messages` from the checkpoint stored in the execution record.
7. Spawn a background task that calls `runAgentLoop` with the resolved provider, model, composed prompt, checkpointed messages, and remaining iteration budget (`maxIterations - currentIteration`). Same `onIteration` callback and EventBus publishing as `start`.
8. Return `{ executionId }` immediately. The caller subscribes separately via `subscribe()`.

Implementation of `handleEvent`:

1. Load the execution record with `SELECT ... FOR UPDATE`. Verify status is `waiting_for_approval`.
2. If approved: append the approval feedback as a **new user message** (not a duplicate tool result) to the checkpointed messages. The checkpointed messages already include the original tool result with `requiresApproval: true` from before the pause. The approval message gives the LLM the human's feedback to inform its next action. Update status to `running`, then call `resume`.
3. If rejected: update status to `cancelled`, set output to rejection reason.

**Error handling in background tasks**: The background task must wrap the entire agent loop in a try/catch. On unhandled exception:
- Set execution status to `failed` with the error message.
- Publish an `error` event via EventBus.
- Log the failure via the audit logger.
This prevents executions from being orphaned in `running` status forever.

**Crash recovery**: On server startup, scan for execution records with status `running` that have no active background task (detectable by a `last_heartbeat` timestamp column or a configurable stale threshold, e.g., `updated_at` older than 2 minutes). Mark these as `interrupted`. They can be resumed manually via the API, or an automatic recovery process can call `resume()` for each. Add this scan to the server startup sequence in Phase 13.

**Graceful shutdown**: When the server receives SIGTERM:
1. Stop accepting new `start()` / `startCustom()` calls.
2. Signal running background tasks to pause after their current iteration (set a `shutdownRequested` flag that the loop checks between iterations).
3. Wait up to a configurable timeout (default: 30s) for tasks to checkpoint and pause.
4. For any tasks that did not pause in time, let them be picked up by crash recovery on the next startup.
5. Flush the audit logger.

**Key design note**: The `onIteration` callback is the checkpoint mechanism. Every iteration, the full conversation state is persisted. This gives you crash recovery without any external workflow engine — if the process dies between iterations, the execution record has everything needed to resume.

**Checkpoint storage scaling path**: v1 stores the full `messages` array as a JSONB column on `agent_executions`. This is simple and atomic — checkpoint + status update in one transaction. If checkpoint sizes become a bottleneck (monitor TOAST pressure and dead tuple counts via `pg_stat_user_tables`), migrate in tiers:
1. **JSONB column** (v1, < 1MB typical) — current approach, no changes needed.
2. **Append-only `execution_messages` table** (1-10MB) — one row per message with a sequence number. Eliminates write amplification. Compaction marks old messages as superseded. Still in PostgreSQL, still transactional.
3. **Object storage** (> 10MB) — write checkpoint blobs to S3/GCS/R2, store a `checkpointKey` reference in the execution row. Trades transactional atomicity (two-step write: bucket then PG) for unlimited blob size and cheap storage. On crash between the two writes, PG points to the previous valid checkpoint — safe but loses one iteration of progress.

**File: `src/runtime/execution/agent-executor.ts`**

This is the high-level executor that ties together the agent loop, tool executor, and durable execution:

```typescript
interface AgentExecutor {
  // Execute an agent (durable — checkpoints after each iteration)
  execute(params: {
    agentDefinitionId: string;
    input: string;
    context: ExecutionContext;
  }): Promise<{ executionId: string; result?: AgentLoopResult }>;
}
```

This wraps `DurableExecutor.start`. Since `start` now returns immediately with `{ executionId }`, the caller uses `subscribe()` to stream events or polls via the executions API. For synchronous callers (e.g. the platform agent's `delegate_task` tool), this wrapper consumes the full event stream internally and returns the final result.

---

### Phase 8: Policy Engine

**File: `src/runtime/policy/types.ts`**

```typescript
type Permission = string;  // e.g. 'data:read', 'data:write', 'agent:execute'

type DataClassification = 'public' | 'internal' | 'confidential' | 'restricted';

const DATA_CLASSIFICATION_HIERARCHY: Record<DataClassification, number> = {
  public: 0,
  internal: 1,
  confidential: 2,
  restricted: 3,
};

interface PolicyEvaluation {
  allowed: boolean;
  reason?: string;
  missingPermissions?: Permission[];
}

interface PolicyContext {
  tenantId: string;
  userId: string;
  userPermissions: Permission[];
  agentId: string;
  agentRequiredPermissions: Permission[];
  toolName?: string;
  toolRequiredPermissions?: Permission[];
  dataClassification: DataClassification;
}
```

**File: `src/runtime/policy/policy-engine.ts`**

```typescript
function evaluatePolicy(context: PolicyContext): PolicyEvaluation;
```

Implementation:

1. Collect all required permissions: agent's `requiredPermissions` + tool's `requiredPermissions` (if a tool is being called).
2. Check that the user has every required permission. If any are missing, return `{ allowed: false, reason: 'Missing permissions: ...', missingPermissions: [...] }`.
3. Check data classification: the user's maximum allowed classification must be >= the agent's data classification (use the hierarchy map).
4. If all checks pass, return `{ allowed: true }`.

This is intentionally simple. The interface is designed so you can swap in OPA, Cedar, or a custom RBAC system later without changing callers.

**Integration**: Update `tool-executor.ts` to call `evaluatePolicy` before executing any tool. On denial, return the `PolicyEvaluation` as a tool result string (not an exception) so the agent can reason about it.

---

### Phase 9: Audit Logger and Execution Tracer

**File: `src/runtime/observability/audit-logger.ts`**

```typescript
type EventType =
  | 'agent_spawned'
  | 'tool_called'
  | 'tool_result'
  | 'delegation'
  | 'permission_denied'
  | 'permission_granted'
  | 'iteration_completed'
  | 'execution_completed'
  | 'execution_failed'
  | 'execution_paused'
  | 'execution_resumed'
  | 'approval_requested'
  | 'approval_received';

interface AuditLogger {
  log(event: {
    executionId: string;
    parentExecutionId?: string;
    tenantId: string;
    userId: string;
    eventType: EventType;
    payload: Record<string, unknown>;
  }): Promise<void>;

  // Flush any buffered events — call on shutdown
  flush(): Promise<void>;
}
```

- Buffer events in memory. Flush to the `execution_events` table in batches: every 100ms or when the buffer reaches 50 events, whichever comes first.
- Use `setInterval` for the time-based flush and check buffer size on each `log` call.
- Implement `flush()` for graceful shutdown (call it in the server's shutdown handler).

**File: `src/runtime/observability/execution-tracer.ts`**

```typescript
interface TraceNode {
  executionId: string;
  agentName: string;
  status: string;
  iterations: number;
  tokenUsage: { input: number; output: number };
  events: ExecutionEvent[];
  children: TraceNode[];
  durationMs: number;
}

interface ExecutionTracer {
  getTrace(executionId: string): Promise<TraceNode>;
}
```

Implementation: recursive query on `agent_executions` (join with `execution_events`), building the tree via `parent_execution_id`. Use a single query with a CTE:

```sql
WITH RECURSIVE exec_tree AS (
  SELECT * FROM agent_executions WHERE id = $1
  UNION ALL
  SELECT e.* FROM agent_executions e
  INNER JOIN exec_tree et ON e.parent_execution_id = et.id
)
SELECT * FROM exec_tree;
```

Then fetch events for all execution IDs in the tree and assemble the `TraceNode` hierarchy in application code.

**Prompt caching observability**: The `iteration_completed` audit event payload should include `cacheReadInputTokens` and `cacheCreationInputTokens` from the iteration's token usage. This enables monitoring cache hit ratio over time. Add an admin endpoint:

**File: `src/api/routes/admin.ts`** (add to existing)

```typescript
// GET /api/v1/admin/cache-stats — prompt cache hit metrics
// Returns aggregate cache read vs creation tokens over a time window.
// A dropping cache hit ratio indicates a bug breaking prefix stability.
admin.get('/cache-stats', async (c) => {
  const hours = parseInt(c.req.query('hours') ?? '24', 10);
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);

  // Query execution_events where eventType = 'iteration_completed'
  // Aggregate: SUM(payload.cacheReadInputTokens), SUM(payload.cacheCreationInputTokens)
  const stats = await getCacheStats(c.get('tenantId'), since);

  return c.json({
    windowHours: hours,
    totalCacheReadTokens: stats.cacheRead,
    totalCacheCreationTokens: stats.cacheCreation,
    cacheHitRatio: stats.cacheRead / (stats.cacheRead + stats.cacheCreation) || 0,
    totalIterations: stats.iterationCount,
  });
});
```

---

### Phase 10: User-Defined Workflow Engine

This is the layer that replaces Inngest with a user-configurable workflow system. Workflows are defined as JSON configuration (stored in the database), not TypeScript code.

**File: `src/runtime/workflow/types.ts`**

```typescript
// A workflow is a directed acyclic graph (DAG) of steps
interface WorkflowDefinition {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
  trigger: WorkflowTrigger;
  // Maximum number of agent steps that can execute concurrently.
  // Limits resource consumption for workflows with high parallelism.
  // Default: 5. Ready steps beyond this limit wait in queue.
  maxConcurrentSteps?: number;
  status: 'draft' | 'active' | 'deprecated';
}

interface WorkflowStep {
  id: string;                        // unique within the workflow, e.g. 'parse_dwg'
  name: string;                      // human-readable name
  type: 'agent' | 'approval';
  config: AgentStepConfig | ApprovalStepConfig;
  dependsOn: DependencyRef[];        // steps that must complete before this runs
}

// A dependency can be unconditional or conditional on the output of the prior step
type DependencyRef =
  | string                           // unconditional: just a step ID
  | { stepId: string; condition: OutputCondition };  // conditional: only satisfied if output matches

// Condition for evaluating step output. Supports multiple matching strategies.
type OutputCondition =
  | { type: 'contains'; value: string }               // String.includes() — simple keyword match
  | { type: 'equals'; value: string }                 // exact string equality
  | { type: 'regex'; pattern: string }                // RegExp test against string output
  | { type: 'jsonpath'; path: string; equals: unknown }; // JSON path match for structured output
  //   Examples:
  //   { type: 'contains', value: 'PASS' }            — output includes "PASS"
  //   { type: 'regex', pattern: '^FAIL:' }            — output starts with "FAIL:"
  //   { type: 'jsonpath', path: '$.status', equals: 'pass' } — output.status === "pass"

// Step runs a specific agent
interface AgentStepConfig {
  agentDefinitionId: string;
  // Natural language description of what this step should do.
  // At runtime, the workflow engine appends all completed dependency outputs
  // as structured context — the agent receives everything and extracts
  // what it needs. No templates, no path references.
  taskDescription: string;
  // Optional JSON Schema for the agent's output. If provided:
  // - The runtime appends "You MUST respond with valid JSON matching this schema: ..."
  //   to the agent's task input.
  // - The runtime validates the output against the schema.
  // - On validation failure, the runtime retries once with the validation error
  //   appended to the input.
  // If omitted, the agent responds with natural language text.
  outputSchema?: Record<string, unknown>;
  timeoutMs?: number;
  // Routing: use an agent to make branching decisions.
  // The agent's output (structured or text) is evaluated against conditions
  // to determine which downstream steps become eligible.
  //
  // Example: a compliance review agent is prompted to respond with either
  // "PASS" or "FAIL". Downstream steps declare conditional dependencies
  // on this step's output using the DependencyRef format:
  //
  //   Step: "generate_report"
  //     dependsOn: [{ stepId: "compliance_review", condition: { type: "contains", value: "PASS" } }]
  //
  //   Step: "remediation"
  //     dependsOn: [{ stepId: "compliance_review", condition: { type: "contains", value: "FAIL" } }]
  //
  // For structured output, use jsonpath conditions:
  //   dependsOn: [{ stepId: "review", condition: { type: "jsonpath", path: "$.status", equals: "pass" } }]
}

// Step pauses for human approval
interface ApprovalStepConfig {
  prompt: string;                    // what to show the approver
  approvers?: string[];              // user IDs who can approve
  timeoutMs?: number;
}

type WorkflowTrigger =
  | { type: 'manual' }
  | { type: 'schedule'; cron: string }
  | { type: 'event'; eventName: string; filter?: Record<string, unknown> };

// Runtime state for a workflow execution
interface WorkflowStepState {
  status: 'pending' | 'running' | 'completed' | 'failed' | 'waiting_for_approval' | 'skipped';
  agentExecutionId?: string;         // links to agent_executions if type is 'agent'
  output?: unknown;
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

// A step's dependencies are satisfied when:
// - For unconditional deps (string): the depended-on step has status 'completed'
// - For conditional deps ({ stepId, condition }): the depended-on step has
//   status 'completed' AND its output satisfies the OutputCondition
//
// If a conditional dependency's step completed but the output does NOT match,
// the dependency is considered "blocked" — the step will never become ready.
// When all paths to a step are blocked, mark it 'skipped' during cleanup.
```

**File: `src/runtime/workflow/workflow-registry.ts`**

CRUD for workflow definitions — same pattern as agent registry:

- `create(tenantId, definition): Promise<WorkflowDefinition>`
- `get(id): Promise<WorkflowDefinition | null>`
- `update(id, updates): Promise<WorkflowDefinition>`
- `list(tenantId, filters?): Promise<WorkflowDefinition[]>`

Validate on write:
- Steps form a valid DAG (no cycles). Use topological sort to verify.
- All `dependsOn` references point to existing step IDs (for both string refs and `{ stepId }` refs).
- Agent steps reference valid agent definition IDs (existence check against the registry).

**File: `src/runtime/workflow/workflow-runner.ts`**

This is the workflow execution engine. It interprets the workflow DAG and executes steps.

```typescript
interface WorkflowRunner {
  start(workflowDefinitionId: string, input: unknown, context: ExecutionContext): Promise<string>; // returns workflow execution ID
  resume(workflowExecutionId: string): Promise<void>;
  handleApproval(workflowExecutionId: string, stepId: string, approved: boolean, feedback?: string): Promise<void>;
}
```

Implementation of `start`:

1. Load the workflow definition.
2. Create a `workflow_executions` record with status `running` and all step states set to `pending`.
3. Call `runNextSteps` (see below).

Implementation of `runNextSteps` (the core scheduling loop):

1. Load the workflow execution's current `stepStates` and `stepOutputs`.
2. Resolve dependencies for all `pending` steps:
   - For each pending step, check every entry in its `dependsOn` array:
     - **Unconditional dep** (string): satisfied if the depended-on step is `completed`.
     - **Conditional dep** (`{ stepId, condition }`): satisfied if the depended-on step is `completed` AND the output satisfies the `OutputCondition` (contains, equals, regex, or jsonpath match).
     - **Blocked conditional dep**: the depended-on step is `completed` but the output does NOT satisfy the condition. This dependency can never be satisfied.
   - A step is "ready" if ALL its dependencies are satisfied.
   - A step is "blocked" if ANY dependency is a blocked conditional dep.
   - **Unrouted output detection**: After resolving all dependencies, if the step that completed has conditional dependents and NONE of their conditions matched, the output is "unrouted." The workflow engine retries the step once, appending to the agent's input: "Your output did not match any expected route. The downstream steps expect one of: [list conditions]. Please respond clearly with one of the expected outputs." If the retry also doesn't match any route, mark the step `failed` with a descriptive error. This prevents workflows from silently dying when an agent produces unexpected output.
   - A step whose dependencies include a blocked conditional dep is marked `skipped`.
3. For each ready step (up to `maxConcurrentSteps - currentlyRunningCount` to respect the concurrency limit), execute in parallel based on its type:
   - **`agent`**: Build the agent's input by combining:
     1. The step's `taskDescription`
     2. All completed dependency outputs, formatted as a structured context block:
        ```
        ## Prior Step Outputs
        ### Step: "parse_dwg" (completed)
        <output>{ "entities": [...], "layers": [...] }</output>
        ### Step: "compliance_review" (completed)
        <output>PASS: All setback requirements met...</output>
        ```
     3. If `outputSchema` is defined, append: "You MUST respond with ONLY valid JSON matching this schema: {schema}. No other text."
     Call `AgentExecutor.execute` with the composed input. If `outputSchema` is defined, validate the output with `JSON.parse` + schema check. On validation failure, retry once with the error message appended. Store the output (parsed JSON or raw text) in `stepOutputs` and mark the step `completed`.
   - **`approval`**: Mark the step `waiting_for_approval`. Create an audit event. The workflow pauses here — `handleApproval` will resume it.
4. After processing all ready steps, persist the updated `stepStates` and `stepOutputs` to the database.
5. If any steps transitioned to `completed` or `skipped`, call `runNextSteps` recursively (there may be newly unblocked steps, or newly blocked steps that should be skipped).
6. If no steps are `pending` or `running`, the workflow is complete. Set workflow status to `completed` and store final output.

**Branching example**: A compliance workflow where the agent decides the next step:

```
Step: "parse_dwg"
  type: agent
  config:
    agentDefinitionId: "dwg-parser"
    taskDescription: "Parse the provided DWG file and extract all structural entities."
    outputSchema: {
      type: "object",
      properties: {
        entities: { type: "array" },
        layers: { type: "array" }
      },
      required: ["entities", "layers"]
    }

Step: "compliance_review"
  type: agent
  dependsOn: ["parse_dwg"]
  config:
    agentDefinitionId: "compliance-reviewer"
    taskDescription: >
      Review the parsed drawing entities against applicable design criteria.
      Begin your response with PASS or FAIL, then explain your findings.

Step: "generate_report"
  type: agent
  dependsOn: [{ stepId: "compliance_review", condition: { type: "contains", value: "PASS" } }]
  config:
    agentDefinitionId: "report-generator"
    taskDescription: "Generate a compliance report confirming all checks passed."

Step: "flag_for_remediation"
  type: agent
  dependsOn: [{ stepId: "compliance_review", condition: { type: "contains", value: "FAIL" } }]
  config:
    agentDefinitionId: "remediation-planner"
    taskDescription: "List specific remediation steps for each compliance violation found."
```

**How data flows**: The `compliance_review` step depends on `parse_dwg`. When it runs, the runtime automatically includes `parse_dwg`'s JSON output in the agent's input context. The agent doesn't need to know about templates or paths — it sees the full parsed output and reasons about it. Similarly, `generate_report` and `flag_for_remediation` both receive all completed prior step outputs. No templates, no interpolation, no path references. The agent extracts what it needs.

Implementation of `handleApproval`:

1. Load the workflow execution.
2. Find the step with the given `stepId`, verify it's in `waiting_for_approval` status.
3. If approved: mark the step `completed`, store the feedback in output, call `runNextSteps`.
4. If rejected: mark the step `failed`, set workflow status to `failed`.

**File: `src/api/routes/workflows.ts`**

```typescript
const workflows = new Hono();

// POST /api/v1/workflows — create workflow definition
workflows.post('/', zValidator('json', createWorkflowSchema), async (c) => { ... });

// GET /api/v1/workflows — list workflow definitions
workflows.get('/', async (c) => { ... });

// GET /api/v1/workflows/:id — get workflow definition
workflows.get('/:id', async (c) => { ... });

// PUT /api/v1/workflows/:id — update workflow definition
workflows.put('/:id', zValidator('json', updateWorkflowSchema), async (c) => { ... });

// POST /api/v1/workflows/:id/execute — start a workflow execution
workflows.post('/:id/execute', zValidator('json', executeWorkflowSchema), async (c) => { ... });

// GET /api/v1/workflows/executions/:id — get workflow execution status
workflows.get('/executions/:id', async (c) => { ... });

// POST /api/v1/workflows/executions/:id/steps/:stepId/approve — approve/reject a step
workflows.post('/executions/:id/steps/:stepId/approve',
  zValidator('json', approvalSchema), async (c) => { ... });

// GET /api/v1/workflows/executions/:id/stream — SSE stream of workflow-level events
// Emits: step_started, step_completed, step_failed, step_waiting_for_approval,
//        step_skipped, workflow_completed, workflow_failed
// Each event includes { stepId, stepName, status, output?, error? }.
// For real-time updates on individual step agent executions, subscribe to the
// step's agentExecutionId via GET /api/v1/execute/stream/:executionId.
workflows.get('/executions/:id/stream', (c) => {
  const workflowExecutionId = c.req.param('id');
  const lastEventId = c.req.header('Last-Event-ID');
  const fromEventId = lastEventId ? parseInt(lastEventId, 10) : undefined;

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => { /* workflow continues in background */ });
    // Workflow events use the same EventBus + DB pattern as agent events.
    // The workflow runner publishes WorkflowEvent instances to the EventBus
    // keyed by workflow execution ID.
    await pipeWorkflowEvents(
      workflowExecutor.subscribe(workflowExecutionId, fromEventId),
      stream,
    );
  });
});

export default workflows;
```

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

---

### Phase 11b: Semantic Routing Pipeline

The Platform Agent's `discover_agents` tool and the `/api/v1/execute` endpoint both need to match a natural language query to the right agent, workflow, or skill. A single LLM call with all resources in context works at small scale, but breaks at hundreds of definitions and suffers from the **question/answer asymmetry problem**: the user asks a *question* ("Can someone check if this building is up to code?") while agent descriptions are *capability statements* ("Reviews construction drawings against building codes").

**Solution: Three-stage pipeline with paired prompts.**

```
Registration time:
  Agent/Workflow/Skill created → DescriptorGenerator (LLM) → embed → store in pgvector

Query time:
  User query → QueryExpander (LLM) → VectorSearch (pgvector) → Reranker (LLM) → RoutingDecision
```

#### Paired Prompts

The descriptor generator and query expander use **matched prompts** that both produce capability-oriented text. Because both sides are generated by paired instructions, they meet in the same semantic space — cosine similarity works even when the user's phrasing diverges from stored descriptions.

- **Query Expander prompt**: "Rewrite this user request as capability statements. Include synonyms and related capabilities." Converts "Is this building up to code?" → "building code compliance checking, fire safety validation, construction plan analysis"
- **Descriptor Generator prompt**: "Generate capability statements for this resource, then generate hypothetical user requests it could handle." Produces text that overlaps with expanded queries.

The prompts are co-located in `src/router/prompts.ts` and must be maintained together. If one changes, the other must be updated to keep the semantic space aligned.

#### Stage 1: Query Expansion

**File: `src/router/query-expander.ts`**

```typescript
export class QueryExpander {
  constructor(private provider: Provider) {}

  async expand(query: string): Promise<ExpandedQuery> {
    // Uses QUERY_EXPANSION_SYSTEM_PROMPT
    // Pure text LLM call (no tools) — returns { originalQuery, expandedText }
  }
}
```

Single LLM call, no tools. Takes the user's raw query and produces retrieval-friendly capability statements.

#### Stage 2: Vector Search

**File: `src/router/vector-search.ts`**

```typescript
export class VectorSearch {
  constructor(private embeddingProvider: EmbeddingProvider, private db: Database) {}

  async search(tenantId: string, expandedText: string, config?: RoutingPipelineConfig): Promise<SearchCandidate[]> {
    // 1. Embed expandedText via embeddingProvider.embed()
    // 2. pgvector cosine distance search on resource_descriptors
    // 3. Filter by tenantId, distance threshold
    // 4. Join with definition tables for metadata (name, description, capabilities)
    // 5. Return top-N candidates ordered by distance
  }
}
```

Uses pgvector's HNSW index for approximate nearest neighbor search. The `resource_descriptors` table stores pre-computed embeddings alongside the LLM-generated descriptor text.

**Embedding Provider**: Separate interface from the chat `Provider` because embeddings are a different capability (text in → float[] out, no tools, no streaming):

```typescript
interface EmbeddingProvider {
  embed(input: string | string[]): Promise<EmbeddingResponse>;
  readonly dimensions: number;  // e.g. 1536 for text-embedding-3-small
}
```

v1 uses OpenAI's `text-embedding-3-small` via the existing `openai` SDK dependency.

#### Stage 3: Re-ranking

**File: `src/router/reranker.ts`**

```typescript
export class Reranker {
  constructor(private provider: Provider) {}

  async rerank(originalQuery: string, candidates: SearchCandidate[]): Promise<RoutingDecision> {
    // Same tool schemas as Router: select_agent, select_workflow, no_match
    // Returns no_match immediately if candidates is empty (no LLM call)
  }
}
```

Takes the narrowed candidate set and uses an LLM to pick the best match with full reasoning. Receives the **original** query (not expanded) so the LLM reasons about the user's actual intent.

#### Registration-Time Pipeline

**File: `src/router/descriptor-generator.ts`**

```typescript
export class DescriptorGenerator {
  constructor(private provider: Provider, private embeddingProvider: EmbeddingProvider, private db: Database) {}

  async generate(input: DescriptorInput): Promise<ResourceDescriptor> {
    // 1. LLM generates descriptor text using DESCRIPTOR_GENERATION_SYSTEM_PROMPT
    // 2. Embed descriptor text
    // 3. Upsert into resource_descriptors table
  }

  async delete(resourceKind: ResourceKind, resourceId: string): Promise<void> {
    // Remove descriptor when resource is deleted
  }
}
```

Called when agents, workflows, or skills are created or updated. The `DescriptorGenerator` should be invoked from the CRUD route handlers (or as an async hook).

#### Orchestrator

**File: `src/router/routing-pipeline.ts`**

```typescript
export class RoutingPipeline {
  constructor(
    private queryExpander: QueryExpander,
    private vectorSearch: VectorSearch,
    private reranker: Reranker,
  ) {}

  async route(tenantId: string, query: string, config?: RoutingPipelineConfig): Promise<RoutingDecision> {
    // 1. Expand query
    // 2. Vector search → candidates
    // 3. If empty → return no_match (skip LLM call)
    // 4. Rerank → RoutingDecision
  }
}
```

#### Integration with Platform Agent

The Platform Agent's `discover_agents` tool uses **stages 1 + 2 only** (query expansion + vector search). The Platform Agent itself acts as the re-ranker — it receives the list of discovered agents and decides which to delegate to via its own reasoning. The full three-stage pipeline is used at the `/api/v1/execute` endpoint when no `agentId` is specified.

#### Infrastructure: pgvector

The `resource_descriptors` table uses PostgreSQL's pgvector extension:
- Docker image changes from `postgres:16-alpine` to `pgvector/pgvector:pg16`
- HNSW index on the embedding column for approximate nearest neighbor search
- Tenant ID B-tree index narrows rows before vector distance calculation
- Unique index on `(resource_kind, resource_id)` — one descriptor per resource

---

### Phase 12: Conversation Compaction

Compaction replaces the traditional summarization approach. Instead of asking an LLM to summarize the conversation (which loses structure and specificity), compaction generates a **compressed representation** of the conversation history that replaces the original messages. This avoids the quadratic inference cost that grows as conversations get longer — self-attention scales with O(n²) of input tokens.

**Compaction is pluggable** — the platform supports two strategies:

1. **Native provider compaction** (preferred): Delegates to the provider's built-in compaction endpoint when available. OpenAI's `/responses/compact` returns opaque items (including `type=compaction` with `encrypted_content`) that preserve the model's latent understanding at the representation level — far more effective than text-based compaction. Gemini supports auto-compaction via interaction IDs in stateful mode.

2. **LLM-based compaction** (fallback): When the provider doesn't support native compaction (e.g. Anthropic currently), the platform queries the same model with a structured compaction prompt. The output is a dense, structured text summary that replaces the original messages.

**File: `src/runtime/execution/compaction/types.ts`**

```typescript
interface CompactionStrategy {
  readonly type: 'native' | 'llm';

  /**
   * Returns true when the conversation should be compacted.
   * Trigger: estimated tokens exceed a configurable threshold
   * (default: 60% of the model's context window).
   */
  shouldCompact(messages: Message[], contextWindowTokens: number): boolean;

  /**
   * Compact the conversation into a smaller representation.
   * Returns a new message array that replaces the original.
   */
  compact(params: CompactionParams): Promise<CompactedConversation>;
}

interface CompactionParams {
  messages: Message[];
  systemPrompt: string;
  provider: LLMProvider;
  model: string;
  preserveLastN: number;       // number of message pairs to keep uncompacted (default: 3)
}
```

**File: `src/runtime/execution/compaction/native-strategy.ts`**

```typescript
/**
 * Delegates compaction to the provider's native endpoint when supported.
 * Falls back to LLM-based compaction if the provider returns null.
 */
export class NativeCompactionStrategy implements CompactionStrategy {
  readonly type = 'native';
  private fallback: LLMCompactionStrategy;

  constructor() {
    this.fallback = new LLMCompactionStrategy();
  }

  shouldCompact(messages: Message[], contextWindowTokens: number): boolean {
    return estimateTokenCount(messages) > contextWindowTokens * 0.6;
  }

  async compact(params: CompactionParams): Promise<CompactedConversation> {
    // Try native compaction first (OpenAI /responses/compact, etc.)
    if (params.provider.compact) {
      const result = await params.provider.compact({
        messages: params.messages,
        model: params.model,
        systemPrompt: params.systemPrompt,
      });
      if (result) return result;
    }

    // Fall back to LLM-based compaction
    return this.fallback.compact(params);
  }
}
```

**File: `src/runtime/execution/compaction/llm-strategy.ts`**

```typescript
const COMPACTION_PROMPT = `You are compacting a conversation for an AI agent that will continue
working after this compaction. Your output replaces the original conversation history.

## Rules
- Preserve ALL tool call results verbatim — these are structured data the agent needs.
- Preserve ALL decisions made and the reasoning behind them.
- Preserve ALL accumulated state: file paths, IDs, intermediate results, variables.
- Preserve the current objective and what work remains.
- Preserve any errors encountered and how they were handled.
- Do NOT paraphrase tool results — include them as-is in a structured format.
- Do NOT editorialize or add interpretation — just compress.

## Output Format
Produce a dense, structured document with these sections:

### Objective
[What the agent is trying to accomplish]

### Completed Work
[List of actions taken, tool calls made, and their results]

### Current State
[All accumulated data, variables, file paths, intermediate results]

### Decisions Made
[Key decisions and reasoning]

### Remaining Work
[What still needs to be done]

### Errors & Recovery
[Any errors encountered and how they were handled]

Compact the following conversation:`;

export class LLMCompactionStrategy implements CompactionStrategy {
  readonly type = 'llm';

  shouldCompact(messages: Message[], contextWindowTokens: number): boolean {
    return estimateTokenCount(messages) > contextWindowTokens * 0.6;
  }

  async compact(params: CompactionParams): Promise<CompactedConversation> {
    const { messages, systemPrompt, provider, model, preserveLastN } = params;

    // Split: everything before the last N pairs gets compacted
    const splitIndex = Math.max(0, messages.length - preserveLastN * 2);
    const toCompact = messages.slice(0, splitIndex);
    const toPreserve = messages.slice(splitIndex);

    if (toCompact.length === 0) return { messages, tokenCount: estimateTokenCount(messages) };

    // Use the same provider/model as the agent — the compacted representation
    // should be optimized for the model that will read it.
    const result = await provider.complete({
      model,
      system: COMPACTION_PROMPT,
      messages: [
        {
          role: 'user',
          content: `## Original System Prompt (for context)\n${systemPrompt}\n\n## Conversation to Compact\n${serializeMessages(toCompact)}`,
        },
      ],
      maxTokens: 8192,
    });

    const compactedText = extractTextContent(result.content);

    const compactedMessages: Message[] = [
      { role: 'user', content: `[Compacted conversation history]\n\n${compactedText}` },
      { role: 'assistant', content: 'Understood. I have the compacted context. Continuing.' },
      ...toPreserve,
    ];

    return { messages: compactedMessages, tokenCount: estimateTokenCount(compactedMessages) };
  }
}
```

**File: `src/runtime/execution/compaction/index.ts`**

```typescript
/**
 * Factory: returns the best available compaction strategy.
 * Always prefers native compaction with LLM fallback.
 */
export function createCompactionStrategy(): CompactionStrategy {
  return new NativeCompactionStrategy();
}
```

**Integration into the agent loop**: After each iteration, check `shouldCompact`. If true, compact the messages array in-place before the next iteration. The checkpoint always stores the current (possibly compacted) messages, so resume-from-checkpoint works transparently.

```typescript
// In runAgentLoop, after each iteration:
const compactionStrategy = createCompactionStrategy();

if (compactionStrategy.shouldCompact(messages, contextWindowTokens)) {
  const beforeTokens = estimateTokenCount(messages);
  const compacted = await compactionStrategy.compact({
    messages,
    systemPrompt: config.systemPrompt,
    provider: config.provider,
    model: config.model,
    preserveLastN: 3, // keep last 3 message pairs uncompacted
  });
  messages.length = 0;
  messages.push(...compacted.messages);

  // Emit a compaction event so the API layer can notify the client.
  // Note: after compaction, prompt cache prefix changes (unavoidable).
  // From this point forward, maintain prefix stability for new cache.
  yield { type: 'compaction', beforeTokens, afterTokens: compacted.tokenCount };
}
```

**Key differences from summarization:**

| Summarization | Compaction |
|---|---|
| Paraphrases content | Preserves structure and data verbatim |
| Loses tool results | Keeps tool results intact |
| Generic "what happened" | Structured sections optimized for agent continuation |
| One-size-fits-all prompt | Uses agent's own provider/model for consistency |
| Can lose critical details | Explicitly preserves state, decisions, and errors |
| Text-only representation | Native: preserves opaque model state (encrypted_content) |

---

### Phase 13: API Wiring and Runtime Facade

**File: `src/runtime/index.ts`**

```typescript
interface AgentPlatformRuntime {
  // Registries
  agents: AgentRegistry;
  skills: SkillRegistry;
  discovery: AgentDiscovery;
  workflows: WorkflowRegistry;
  providers: ProviderRegistry;

  // Execution — all return AsyncGenerator for streaming
  execute(request: {
    tenantId: string;
    userId: string;
    userPermissions: Permission[];
    request: string;
    agentId?: string;
    workflowId?: string;
  }): AsyncGenerator<AgentEvent>;

  getExecution(executionId: string): Promise<ExecutionRecord>;
  getWorkflowExecution(workflowExecutionId: string): Promise<WorkflowExecutionRecord>;
  getTrace(executionId: string): Promise<TraceNode>;
  
  approveExecution(executionId: string, approved: boolean, feedback?: string): Promise<void>;
  approveWorkflowStep(workflowExecutionId: string, stepId: string, approved: boolean, feedback?: string): Promise<void>;
}
```

Routing logic in `execute`:
- If `agentId` is provided → run that agent directly via `durableExecutor.start` (streaming).
- If `workflowId` is provided → run that workflow via `workflowRunner.start`.
- If neither → route through the platform agent via `runPlatformAgent` (streaming).

**File: `src/api/server.ts` (updated)**

```typescript
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { cors } from 'hono/cors';
import agents from './routes/agents';
import skills from './routes/skills';
import execute from './routes/execute';
import workflows from './routes/workflows';
import executions from './routes/executions';
import { errorHandler } from './middleware/error-handler';
import { tenantMiddleware } from './middleware/tenant';

const app = new Hono();

// Global middleware
app.use('*', logger());
app.use('*', cors());
app.use('/api/*', tenantMiddleware);
app.onError(errorHandler);

// Health
app.get('/health', (c) => c.json({
  status: 'ok',
  providers: providerRegistry.list(),
  timestamp: new Date().toISOString(),
}));

// Routes
app.route('/api/v1/agents', agents);
app.route('/api/v1/skills', skills);
app.route('/api/v1/execute', execute);
app.route('/api/v1/workflows', workflows);
app.route('/api/v1/executions', executions);

export default {
  port: parseInt(process.env.PORT ?? '3000', 10),
  fetch: app.fetch,
};
```

**File: `src/api/middleware/error-handler.ts`**

```typescript
import type { ErrorHandler } from 'hono';

export const errorHandler: ErrorHandler = (err, c) => {
  // Map known error types to HTTP status codes
  if (err instanceof NotFoundError) return c.json({ error: err.message }, 404);
  if (err instanceof ValidationError) return c.json({ error: err.message, details: err.details }, 400);
  if (err instanceof PermissionDeniedError) return c.json({ error: err.message }, 403);
  
  // Unknown errors — log and return 500
  console.error('Unhandled error:', err);
  return c.json({ error: 'Internal server error' }, 500);
};
```

**File: `src/api/middleware/tenant.ts`**

For v1, extract tenant context from a header:

```typescript
export const tenantMiddleware = async (c, next) => {
  const tenantId = c.req.header('X-Tenant-ID');
  const userId = c.req.header('X-User-ID');
  if (!tenantId || !userId) return c.json({ error: 'Missing tenant context' }, 401);
  c.set('tenantId', tenantId);
  c.set('userId', userId);
  await next();
};
```

This is a stub. Replace with real JWT/OAuth validation later.

---

### Phase 14: Code Execution Sandbox

Agents often need to run code — data analysis, computation, file generation, validation, format conversion. Rather than building bespoke tools for each of these, the platform provides a sandboxed code execution environment that the LLM can use directly. The agent writes code, the sandbox executes it, and the result (stdout, stderr, exit code, generated files) comes back as a tool result.

Code execution is **opt-in per agent definition** via the `sandboxConfig` column. When set, the runtime automatically registers the `code_execute` built-in tool for that agent — no manual tool wiring required.

**Key design decisions:**

1. **It's just a tool.** `code_execute` is a built-in tool like any other. The agent loop doesn't change. The LLM calls it, gets a tool result, continues.
2. **Sandbox persists across calls within an execution.** The agent might install `pandas` in call 1, write a CSV parser in call 2, and run analysis in call 3. All happen in the same sandbox with shared filesystem and installed packages.
3. **Sandbox is NOT checkpointed.** If the process crashes and resumes from checkpoint, the sandbox is gone. The conversation history has the code and outputs, so the agent knows what it ran and can re-execute if needed. This is a deliberate simplification — snapshotting container filesystems adds enormous complexity for marginal benefit.
4. **Docker is the default sandbox provider.** Well-understood, your infra team already knows it, resource limits are straightforward with cgroups. The provider interface is pluggable for alternatives (E2B, Firecracker, gVisor).

#### Sandbox Provider Interface

**File: `src/runtime/sandbox/types.ts`**

```typescript
interface CodeSandbox {
  readonly id: string;

  /**
   * Execute code in the sandbox. The sandbox persists between calls —
   * installed packages, written files, and environment state carry over.
   */
  execute(params: {
    language: 'python' | 'bash' | 'javascript';
    code: string;
    timeoutMs: number;
  }): Promise<CodeExecutionResult>;

  /**
   * Read a file from the sandbox filesystem.
   * Used to retrieve generated artifacts (charts, CSVs, reports, etc.)
   */
  readFile(path: string): Promise<Buffer>;

  /**
   * Write a file into the sandbox filesystem.
   * Used to inject user-uploaded data for analysis.
   */
  writeFile(path: string, content: Buffer): Promise<void>;

  /**
   * Destroy the sandbox and release all resources.
   * Called when the agent execution completes or is cancelled.
   */
  destroy(): Promise<void>;
}

interface CodeExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  /** Files written to /output in the sandbox — surfaced to the agent */
  artifacts: Array<{
    path: string;
    mimeType: string;
    sizeBytes: number;
  }>;
  durationMs: number;
  /** True if execution was killed by timeout */
  timedOut: boolean;
}

interface SandboxProvider {
  readonly type: string;  // e.g. 'docker', 'e2b'
  create(config: SandboxConfig): Promise<CodeSandbox>;
}

interface SandboxConfig {
  /** Memory limit in MB. Default: 512 */
  memoryMB: number;
  /** CPU shares (1024 = 1 CPU). Default: 1024 */
  cpuShares: number;
  /** Disk space limit in MB. Default: 1024 */
  diskMB: number;
  /** Whether the sandbox has network access. Default: false */
  networkEnabled: boolean;
  /** Base Docker image. Default: 'agent-platform/sandbox:latest' */
  baseImage: string;
  /** Pre-install commands run once at sandbox creation (e.g. 'pip install pandas numpy') */
  setupCommands?: string[];
}

/** Schema for the agent_definitions.sandboxConfig column */
interface AgentSandboxConfig {
  enabled: boolean;
  memoryMB?: number;        // overrides SandboxConfig default
  cpuShares?: number;
  diskMB?: number;
  networkEnabled?: boolean;
  baseImage?: string;
  setupCommands?: string[];
  /** Languages the agent is allowed to use. Default: all. */
  allowedLanguages?: Array<'python' | 'bash' | 'javascript'>;
  /** Per-execution timeout for code_execute calls in seconds. Default: 30 */
  defaultTimeoutSeconds?: number;
  /** Max timeout the agent can request per call in seconds. Default: 300 */
  maxTimeoutSeconds?: number;
}
```

#### Docker Sandbox Provider

**File: `src/runtime/sandbox/docker-provider.ts`**

```typescript
import { SandboxProvider, SandboxConfig, CodeSandbox, CodeExecutionResult } from './types';

export class DockerSandboxProvider implements SandboxProvider {
  readonly type = 'docker';

  async create(config: SandboxConfig): Promise<CodeSandbox> {
    return new DockerSandbox(config);
  }
}

class DockerSandbox implements CodeSandbox {
  readonly id: string;
  private containerId: string | null = null;
  private config: SandboxConfig;

  constructor(config: SandboxConfig) {
    this.id = crypto.randomUUID();
    this.config = config;
  }

  /**
   * Lazily creates the container on first execute() call.
   * Uses Docker Engine API via unix socket (/var/run/docker.sock).
   *
   * Container config:
   *   - Image: config.baseImage (default: 'agent-platform/sandbox:latest')
   *   - Memory: config.memoryMB (--memory flag)
   *   - CPU: config.cpuShares (--cpu-shares flag)
   *   - Disk: tmpfs mount with size limit at /workspace
   *   - Network: 'none' unless config.networkEnabled
   *   - Security: --read-only rootfs, --no-new-privileges, drop all caps
   *   - Entrypoint: sleep infinity (container stays alive, we exec into it)
   *   - Working dir: /workspace
   *   - User: non-root (uid 1000)
   */
  private async ensureContainer(): Promise<string> {
    if (this.containerId) return this.containerId;

    // POST /containers/create
    const createBody = {
      Image: this.config.baseImage,
      Cmd: ['sleep', 'infinity'],
      WorkingDir: '/workspace',
      User: '1000:1000',
      HostConfig: {
        Memory: this.config.memoryMB * 1024 * 1024,
        CpuShares: this.config.cpuShares,
        NetworkMode: this.config.networkEnabled ? 'bridge' : 'none',
        ReadonlyRootfs: true,
        SecurityOpt: ['no-new-privileges'],
        CapDrop: ['ALL'],
        Tmpfs: {
          '/workspace': `size=${this.config.diskMB}m,uid=1000,gid=1000`,
          '/tmp': 'size=64m',
          '/output': `size=${this.config.diskMB}m,uid=1000,gid=1000`,
        },
      },
      // Labels for cleanup sweeper
      Labels: {
        'agent-platform.sandbox-id': this.id,
        'agent-platform.created-at': new Date().toISOString(),
      },
    };

    // Implementation: Use Bun's fetch against the Docker socket
    // POST http://localhost/containers/create → containerId
    // POST http://localhost/containers/{id}/start
    this.containerId = await dockerCreate(createBody);
    await dockerStart(this.containerId);

    // Run setup commands (e.g. pip install) if configured
    if (this.config.setupCommands?.length) {
      for (const cmd of this.config.setupCommands) {
        await this.execInContainer(['bash', '-c', cmd], 60_000);
      }
    }

    return this.containerId;
  }

  async execute(params: {
    language: 'python' | 'bash' | 'javascript';
    code: string;
    timeoutMs: number;
  }): Promise<CodeExecutionResult> {
    const containerId = await this.ensureContainer();
    const start = Date.now();

    // Write code to a temp file, then exec the appropriate interpreter
    const filename = {
      python: '/workspace/_exec.py',
      bash: '/workspace/_exec.sh',
      javascript: '/workspace/_exec.mjs',
    }[params.language];

    const interpreter = {
      python: ['python3', filename],
      bash: ['bash', filename],
      javascript: ['node', filename],
    }[params.language];

    // Write the code file via docker exec
    await this.execInContainer(
      ['bash', '-c', `cat > ${filename} << 'AGENT_CODE_EOF'\n${params.code}\nAGENT_CODE_EOF`],
      5000,
    );

    // Execute with timeout
    const { stdout, stderr, exitCode, timedOut } = await this.execInContainer(
      interpreter,
      params.timeoutMs,
    );

    // List files in /output directory for artifacts
    const artifacts = await this.listOutputArtifacts();

    return {
      stdout: truncate(stdout, 100_000),  // Cap output to avoid huge tool results
      stderr: truncate(stderr, 50_000),
      exitCode: timedOut ? 124 : exitCode,
      artifacts,
      durationMs: Date.now() - start,
      timedOut,
    };
  }

  async readFile(path: string): Promise<Buffer> {
    const containerId = await this.ensureContainer();
    // GET /containers/{id}/archive?path={path}
    return dockerReadFile(containerId, path);
  }

  async writeFile(path: string, content: Buffer): Promise<void> {
    const containerId = await this.ensureContainer();
    // PUT /containers/{id}/archive?path={dirname}
    await dockerWriteFile(containerId, path, content);
  }

  async destroy(): Promise<void> {
    if (!this.containerId) return;
    // POST /containers/{id}/stop + DELETE /containers/{id}?force=true
    await dockerStop(this.containerId);
    await dockerRemove(this.containerId);
    this.containerId = null;
  }

  /**
   * docker exec with timeout. Returns stdout, stderr, exitCode.
   * Implementation: POST /containers/{id}/exec → exec ID
   *                 POST /exec/{id}/start → multiplexed stream
   *                 Demux stdout/stderr from Docker stream protocol.
   *                 Race against setTimeout for timeout enforcement.
   */
  private async execInContainer(
    cmd: string[],
    timeoutMs: number,
  ): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
    // Implementation detail: Docker Engine API exec create + start
    // with AbortController timeout
    throw new Error('Implementation: Docker Engine API');
  }

  private async listOutputArtifacts(): Promise<CodeExecutionResult['artifacts']> {
    // exec: find /output -type f -printf '%p\t%s\n'
    // Parse and return with mimeType inferred from extension
    throw new Error('Implementation: Docker exec + parse');
  }
}

// --- Docker Engine API helpers ---
// All use Bun's fetch against the unix socket:
//   fetch('http://localhost/v1.44/containers/create', { unix: '/var/run/docker.sock', ... })
// These are thin wrappers — no Docker SDK dependency needed.
async function dockerCreate(body: unknown): Promise<string> { /* ... */ }
async function dockerStart(containerId: string): Promise<void> { /* ... */ }
async function dockerStop(containerId: string): Promise<void> { /* ... */ }
async function dockerRemove(containerId: string): Promise<void> { /* ... */ }
async function dockerReadFile(containerId: string, path: string): Promise<Buffer> { /* ... */ }
async function dockerWriteFile(containerId: string, path: string, content: Buffer): Promise<void> { /* ... */ }

function truncate(s: string, maxLength: number): string {
  if (s.length <= maxLength) return s;
  return s.slice(0, maxLength) + `\n... [truncated, ${s.length - maxLength} chars omitted]`;
}
```

#### Sandbox Base Image

**File: `docker/sandbox/Dockerfile`**

```dockerfile
FROM python:3.12-slim

# Non-root user
RUN groupadd -g 1000 sandbox && useradd -u 1000 -g sandbox -m sandbox

# Python essentials (pre-installed so agents don't wait for pip install on every execution)
RUN pip install --no-cache-dir \
    pandas numpy scipy matplotlib seaborn \
    requests httpx beautifulsoup4 \
    pyyaml toml jsonschema \
    tabulate openpyxl xlsxwriter

# Node.js for JavaScript execution
RUN apt-get update && apt-get install -y --no-install-recommends \
    nodejs npm \
    && rm -rf /var/lib/apt/lists/*

# Working directories
RUN mkdir -p /workspace /output && chown sandbox:sandbox /workspace /output

USER sandbox
WORKDIR /workspace
```

Build and tag: `docker build -t agent-platform/sandbox:latest docker/sandbox/`

#### Built-in Tool Registration

**File: `src/runtime/sandbox/code-execute-tool.ts`**

```typescript
import type { RuntimeToolDefinition } from '../execution/types';
import type { CodeSandbox, AgentSandboxConfig } from './types';

/**
 * Creates the code_execute RuntimeToolDefinition for an agent with sandbox enabled.
 * The sandbox reference is captured in the closure — the tool executor doesn't need
 * to know about sandboxes; it just calls the tool handler like any other tool.
 */
export function createCodeExecuteTool(
  sandbox: CodeSandbox,
  agentSandboxConfig: AgentSandboxConfig,
): RuntimeToolDefinition {
  const allowedLanguages = agentSandboxConfig.allowedLanguages ?? ['python', 'bash', 'javascript'];
  const defaultTimeout = (agentSandboxConfig.defaultTimeoutSeconds ?? 30) * 1000;
  const maxTimeout = (agentSandboxConfig.maxTimeoutSeconds ?? 300) * 1000;

  return {
    name: 'code_execute',
    description: `Execute code in a persistent sandboxed environment. ` +
      `Supported languages: ${allowedLanguages.join(', ')}. ` +
      `The sandbox persists across calls — installed packages, written files, and ` +
      `environment state carry over between calls. ` +
      `Write output files to /output/ to make them available as artifacts. ` +
      `Network access is ${agentSandboxConfig.networkEnabled ? 'enabled' : 'disabled'}.`,
    inputSchema: {
      type: 'object',
      properties: {
        language: {
          type: 'string',
          enum: allowedLanguages,
          description: 'Programming language to execute',
        },
        code: {
          type: 'string',
          description: 'Source code to execute. For Python, all output should use print(). For JavaScript, use console.log().',
        },
        timeoutSeconds: {
          type: 'number',
          description: `Execution timeout in seconds. Default: ${agentSandboxConfig.defaultTimeoutSeconds ?? 30}, max: ${agentSandboxConfig.maxTimeoutSeconds ?? 300}`,
          default: agentSandboxConfig.defaultTimeoutSeconds ?? 30,
          maximum: agentSandboxConfig.maxTimeoutSeconds ?? 300,
        },
      },
      required: ['language', 'code'],
    },
    handler: async (input) => {
      const { language, code, timeoutSeconds } = input as {
        language: 'python' | 'bash' | 'javascript';
        code: string;
        timeoutSeconds?: number;
      };

      const timeoutMs = Math.min(
        (timeoutSeconds ?? agentSandboxConfig.defaultTimeoutSeconds ?? 30) * 1000,
        maxTimeout,
      );

      const result = await sandbox.execute({ language, code, timeoutMs });

      // Format as a structured string the LLM can parse
      const parts: string[] = [];
      if (result.stdout) parts.push(`STDOUT:\n${result.stdout}`);
      if (result.stderr) parts.push(`STDERR:\n${result.stderr}`);
      parts.push(`EXIT CODE: ${result.exitCode}`);
      parts.push(`DURATION: ${result.durationMs}ms`);
      if (result.timedOut) parts.push(`⚠ EXECUTION TIMED OUT after ${timeoutMs}ms`);
      if (result.artifacts.length > 0) {
        parts.push(`ARTIFACTS:\n${result.artifacts.map(a => `  ${a.path} (${a.mimeType}, ${a.sizeBytes} bytes)`).join('\n')}`);
      }

      return JSON.stringify({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        artifacts: result.artifacts,
        durationMs: result.durationMs,
        timedOut: result.timedOut,
      });
    },
    // No special permissions required — sandbox access is governed by the
    // agent definition's sandboxConfig. If the agent has it, it can use it.
    timeoutMs: maxTimeout + 5000,  // Tool timeout slightly exceeds max code timeout
  };
}
```

#### Sandbox Lifecycle Management

**File: `src/runtime/sandbox/sandbox-manager.ts`**

```typescript
import type { SandboxProvider, CodeSandbox, SandboxConfig, AgentSandboxConfig } from './types';
import { logger } from '../../shared/logger';

const DEFAULT_SANDBOX_CONFIG: SandboxConfig = {
  memoryMB: 512,
  cpuShares: 1024,
  diskMB: 1024,
  networkEnabled: false,
  baseImage: 'agent-platform/sandbox:latest',
};

/**
 * Manages sandbox lifecycle scoped to agent executions.
 *
 * - Sandboxes are created lazily on first code_execute call (via the tool handler).
 * - Sandboxes persist across tool calls within an execution.
 * - Sandboxes are destroyed when the execution completes (or is cancelled).
 * - A cleanup sweeper destroys orphaned sandboxes (crash recovery).
 */
export class SandboxManager {
  // executionId → sandbox
  private sandboxes = new Map<string, CodeSandbox>();

  constructor(private provider: SandboxProvider) {}

  /**
   * Get or create a sandbox for an execution.
   * Called by the durable executor when setting up tools for an agent
   * that has sandboxConfig.enabled = true.
   */
  async getOrCreate(
    executionId: string,
    agentSandboxConfig: AgentSandboxConfig,
  ): Promise<CodeSandbox> {
    const existing = this.sandboxes.get(executionId);
    if (existing) return existing;

    const config: SandboxConfig = {
      ...DEFAULT_SANDBOX_CONFIG,
      ...(agentSandboxConfig.memoryMB && { memoryMB: agentSandboxConfig.memoryMB }),
      ...(agentSandboxConfig.cpuShares && { cpuShares: agentSandboxConfig.cpuShares }),
      ...(agentSandboxConfig.diskMB && { diskMB: agentSandboxConfig.diskMB }),
      ...(agentSandboxConfig.networkEnabled !== undefined && { networkEnabled: agentSandboxConfig.networkEnabled }),
      ...(agentSandboxConfig.baseImage && { baseImage: agentSandboxConfig.baseImage }),
      ...(agentSandboxConfig.setupCommands && { setupCommands: agentSandboxConfig.setupCommands }),
    };

    const sandbox = await this.provider.create(config);
    this.sandboxes.set(executionId, sandbox);

    logger.info({ executionId, sandboxId: sandbox.id, config },
      'Sandbox created for execution');

    return sandbox;
  }

  /**
   * Destroy the sandbox for an execution.
   * Called by the durable executor when the execution completes, fails, or is cancelled.
   */
  async destroy(executionId: string): Promise<void> {
    const sandbox = this.sandboxes.get(executionId);
    if (!sandbox) return;

    try {
      await sandbox.destroy();
      logger.info({ executionId, sandboxId: sandbox.id }, 'Sandbox destroyed');
    } catch (error) {
      logger.error({ executionId, sandboxId: sandbox.id, error },
        'Failed to destroy sandbox — will be cleaned up by sweeper');
    } finally {
      this.sandboxes.delete(executionId);
    }
  }

  /**
   * Destroy all sandboxes managed by this instance.
   * Called on graceful shutdown.
   */
  async destroyAll(): Promise<void> {
    const entries = [...this.sandboxes.entries()];
    await Promise.allSettled(
      entries.map(([executionId]) => this.destroy(executionId)),
    );
  }
}
```

#### Orphan Sandbox Cleanup

Since sandboxes are not checkpointed, a process crash leaves Docker containers running. A periodic sweeper cleans them up:

```typescript
/**
 * Sweeper that destroys orphaned sandbox containers.
 * Runs on a cron interval (default: every 5 minutes).
 *
 * Uses Docker's label filter to find containers tagged with
 * 'agent-platform.sandbox-id' that have been running longer than
 * the max execution timeout (default: 30 minutes).
 *
 * Implementation:
 *   GET /containers/json?filters={"label":["agent-platform.sandbox-id"]}
 *   For each container where created_at + maxAge < now:
 *     POST /containers/{id}/stop
 *     DELETE /containers/{id}?force=true
 */
async function sweepOrphanedSandboxes(maxAgeMs: number = 30 * 60 * 1000): Promise<number> {
  // Returns count of containers cleaned up
}
```

#### Integration with Durable Executor

The durable executor (Phase 7) integrates sandbox lifecycle with agent execution:

```typescript
// In DurableExecutor.start():

// 1. Load agent definition
const agentDef = await agentRegistry.get(agentDefinitionId);

// 2. If agent has sandbox enabled, create the code_execute tool
let sandboxTool: RuntimeToolDefinition | undefined;
if (agentDef.sandboxConfig?.enabled) {
  const sandbox = await sandboxManager.getOrCreate(executionId, agentDef.sandboxConfig);
  sandboxTool = createCodeExecuteTool(sandbox, agentDef.sandboxConfig);
}

// 3. Compose tool list — agent's declared tools + sandbox tool if enabled
const agentTools = await toolRegistry.getForAgent(agentDefinitionId);
const allTools = sandboxTool ? [...agentTools, sandboxTool] : agentTools;

// 4. Run the agent loop with the composed tools
const eventSource = runAgentLoop({
  executionId,
  provider,
  model: agentDef.model,
  systemPrompt: composedPrompt,
  tools: allTools.map(toProviderToolDefinition),  // Strip handler for LLM
  // ...
  onToolCall: async (toolCall) => {
    // Tool executor handles code_execute like any other tool
    return toolExecutor.execute(toolCall.name, toolCall.input, toolCall.id, context, allTools);
  },
});

// 5. When execution completes, destroy the sandbox
try {
  for await (const event of eventSource) {
    await eventBus.publish({ ...event, executionId });
    await persistEvent(executionId, event);
  }
} finally {
  // Always destroy — whether success, failure, or cancellation
  await sandboxManager.destroy(executionId);
}
```

#### Integration with Resume

When an execution resumes from checkpoint, the sandbox is gone (by design). The agent has the conversation history showing what code it ran and what results it got. If it needs to re-execute code, it calls `code_execute` again — which lazily creates a fresh sandbox.

```typescript
// In DurableExecutor.resume():

// Same setup as start() — if the agent has sandbox enabled,
// create a fresh code_execute tool with a new sandbox.
// The agent sees the previous code execution results in its
// conversation history and can decide whether to re-run anything.
if (agentDef.sandboxConfig?.enabled) {
  const sandbox = await sandboxManager.getOrCreate(executionId, agentDef.sandboxConfig);
  sandboxTool = createCodeExecuteTool(sandbox, agentDef.sandboxConfig);
}
```

#### Security Considerations

1. **No root in sandbox.** All code runs as uid 1000. The rootfs is read-only. Only `/workspace`, `/tmp`, and `/output` are writable (via tmpfs).
2. **Network disabled by default.** Agents that need to fetch URLs or call APIs can opt-in via `sandboxConfig.networkEnabled`, but this should be rare and requires explicit configuration.
3. **Resource limits enforced by Docker.** Memory, CPU, and disk are capped at the cgroup level. A runaway process is killed by the OOM killer, not by the platform.
4. **No capability escalation.** `--no-new-privileges` and `CAP_DROP ALL` prevent privilege escalation inside the container.
5. **Truncated output.** stdout/stderr are capped at 100KB/50KB to prevent the LLM context from being overwhelmed by large outputs.
6. **Timeout enforcement.** Every execution has a hard timeout enforced via `AbortController`. Timed-out processes get exit code 124 (matching `timeout(1)` convention).
7. **Cleanup sweeper.** Orphaned containers from crashes are cleaned up by a periodic sweeper that checks Docker labels.

#### Environment Configuration

```bash
# Sandbox provider selection
SANDBOX_PROVIDER=docker               # 'docker' (default) or 'e2b' (future)

# Docker socket path (for Docker provider)
DOCKER_SOCKET_PATH=/var/run/docker.sock

# Default sandbox resource limits (overridden by agent's sandboxConfig)
SANDBOX_DEFAULT_MEMORY_MB=512
SANDBOX_DEFAULT_CPU_SHARES=1024
SANDBOX_DEFAULT_DISK_MB=1024
SANDBOX_DEFAULT_NETWORK=false

# Sandbox cleanup sweeper
SANDBOX_SWEEPER_INTERVAL_MS=300000     # 5 minutes
SANDBOX_MAX_AGE_MS=1800000             # 30 minutes — containers older than this are killed
```

#### File Structure

```
src/runtime/sandbox/
├── types.ts                  # CodeSandbox, SandboxProvider, SandboxConfig interfaces
├── docker-provider.ts        # Docker Engine API implementation
├── code-execute-tool.ts      # Built-in code_execute RuntimeToolDefinition factory
├── sandbox-manager.ts        # Lifecycle: create, get, destroy, cleanup
└── index.ts                  # Export factory: createSandboxProvider()

docker/sandbox/
└── Dockerfile                # Base sandbox image with Python, Node.js, common packages
```

---

## Key Design Principles

1. **The runtime is deterministic. The agents are intelligent.** Never let the LLM decide permission checks, audit logging, or resource limits. These are always enforced by the runtime.

2. **Provider agnostic.** Agents specify their own provider and model. The platform doesn't care whether an agent uses Claude, GPT-4, Gemini, or a fine-tuned model. The `LLMProvider` interface normalizes everything. Ships with Anthropic (Messages API), OpenAI (Responses API), and Gemini (Interactions API) implementations. The platform agent's provider is configured via environment variables, not hardcoded.

3. **Stream everything.** The agent loop is an `AsyncGenerator<AgentEvent>`. The API layer serves SSE. Users see reasoning tokens, tool calls, and results in real-time. Streaming propagates through the full stack: agent loop → durable executor → API route → SSE → client.

4. **Prompt caching is the primary performance optimization.** The prompt for each LLM call must form a stable, growing prefix. Static content (system prompt, tool definitions) at the beginning, variable content appended to the end. Tool definitions serialized in deterministic order. Reasoning blocks (including opaque data) preserved verbatim. Mid-conversation config changes append new messages rather than modifying earlier ones. Cache hit ratio is monitored — drops indicate a bug breaking prefix stability.

5. **Permission denials are data, not exceptions.** Return them as tool results so agents can reason about access failures and adapt.

6. **Workflows are data, not code.** Stored as JSON in the database, interpreted at runtime. Users create and modify workflows without deploying code. The workflow engine is deterministic — the only "intelligence" lives in the agent steps. Branching decisions are made by agents (via conditional dependencies on agent output), not by expression evaluators. Agents do the thinking, the runtime does the routing.

7. **Checkpoint everything.** After every agentic loop iteration, persist the full conversation state. After every workflow step, persist step states and outputs. This gives you crash recovery and long-running pause/resume without any external workflow engine.

8. **Compact, don't summarize. Prefer native compaction.** When conversations exceed context limits, use the provider's native compaction endpoint (OpenAI's `/responses/compact`, Gemini's interaction-based compaction) which preserves model state at the representation level. When native compaction isn't available, fall back to LLM-based compaction that produces a dense structured representation preserving tool results, decisions, and state verbatim. Both strategies are pluggable behind the `CompactionStrategy` interface.

9. **Observe everything.** Every tool call, delegation, permission check, and state transition gets an audit event. The execution tracer reconstructs the full tree.

10. **Token budgets are real.** Track usage at every level, including cache read/creation tokens. The platform agent's budget includes sub-agent usage. Force conclusion when budgets are exhausted.

11. **Fail gracefully at every level.** Tool errors → tool results. Sub-agent failures → platform agent retries or reports. Workflow step failures → workflow engine handles based on configuration. User always gets a clear error with an execution ID.

12. **Skills are explicit, not discovered.** Skills are declared dependencies of agent definitions, bound at configuration time, and always injected by the runtime. The LLM never decides whether to load a skill — if an agent references a skill, it's always in the system prompt. This makes agent behavior deterministic and auditable.

13. **The platform agent is not a domain agent.** It's a singleton system component with elevated permissions, configured via environment (not database), and has fundamentally different lifecycle and concerns than the domain agents it orchestrates.

14. **Users can steer agents mid-turn.** User messages submitted during an agent's tool execution loop are queued and injected between iterations. The LLM sees them on its next inference call and can adjust its plan. This enables interactive collaboration without breaking message alternation or interrupting in-flight tool execution.

15. **Stateless instances, durable events.** Agent executions run as background tasks that always run to completion regardless of client connectivity. Events are durably stored in PostgreSQL (`execution_events`) and fan out in real-time via a pluggable `EventBus` interface. SSE reconnection uses a two-phase subscribe: DB catch-up for missed events, then EventBus for live delivery. This means any server instance can serve any reconnection — the system is horizontally scalable without sticky sessions. Swap the `EventBus` implementation (in-memory → Redis → SQS → GCP Pub/Sub) based on deployment topology.

16. **Code execution is a tool, not a mode.** Agents that need to run code get a sandboxed environment via a built-in `code_execute` tool — the agent loop doesn't change. Sandboxes are Docker containers with read-only rootfs, no capabilities, no root, and optional network. They persist across tool calls within an execution but are NOT checkpointed — a resumed execution gets a fresh sandbox. The agent's conversation history has the code and outputs, so it knows what it already ran.

---

## Deployment Architecture

### System Planes

The platform is organized into four planes with strict data flow boundaries:

| Plane | Responsibility | Location | What flows through it |
|-------|---------------|----------|----------------------|
| **Management Plane** | Author, configure, deploy | Central (our cloud) | Definition CRUD, marketplace, publishing, installations, tenant config |
| **Control Plane** | Orchestrate, schedule, route | Central (our cloud) | Job dispatch, worker registration, heartbeat, AI routing decisions |
| **Data Plane** | Execute, persist, stream | Customer environment | LLM calls, tool execution, events, checkpoints, conversation state |
| **Observation Plane** | Monitor, audit, trace | Split | Execution traces stay in data plane; anonymized metrics (token counts, latency, error rates) sent to central |

**Critical governance rule**: Execution content (prompts, LLM responses, tool inputs/outputs, conversation history) never leaves the data plane. Only anonymized aggregate metrics cross the data plane boundary.

### Dispatcher-Worker Pattern

Workers are long-lived processes deployed in customer environments. They connect outbound to the central control plane — no inbound firewall rules required.

**Control Plane (WebSocket):**
- Worker registers with dispatcher, declaring capabilities (which agent types it can run)
- Dispatcher pushes job assignments to workers
- Workers send heartbeats; dispatcher detects failures and reassigns

**Data Plane (independent connection):**
- Workers connect to a local Data Plane Node (in customer's environment)
- Write execution events and checkpoints to local PostgreSQL
- Publish real-time events via local EventBus
- Clients connect to Data Plane Node for SSE streaming and queries

Workers maintain two independent connections — one to the control plane (dispatch) and one to the data plane (execution). These never cross. The dispatcher never sees execution content. The data plane never handles job scheduling.

### Data Plane Node

A platform-provided service deployed in the customer's environment. Handles:

- **Event relay**: Workers publish execution events → Node fans out to subscribed clients via SSE
- **State persistence**: Writes checkpoints, messages, execution status to local PostgreSQL
- **Resumption**: When a worker crashes, another worker queries the Node for last checkpoint and resumes
- **Local API**: Clients query execution history and conversation state — all served from local DB

### Deployment Modes

**v1: Self-contained** — Everything runs in a single process. No dispatcher, no WebSocket, no separate Data Plane Node. Direct function calls and a local PostgreSQL. The plane boundaries exist in code (clean interfaces) but not in infrastructure.

**v2: Full SaaS** — We run everything. All planes in our cloud. Complete observability. Suitable for teams without strict data residency requirements.

**v3: BYOC (Bring Your Own Cloud)** — Central management + control planes in our cloud. Data plane in customer's cloud. Workers connect outbound to our dispatcher, read/write data locally. Customer data never leaves their environment. The most complex to operate but most compelling for enterprise.

### What Crosses the Boundary

| Direction | What flows | Sensitivity |
|-----------|-----------|-------------|
| Customer → Central | Worker registration, heartbeats, capability declarations, job acknowledgments, anonymized metrics (token counts, latency — not content) | LOW |
| Central → Customer | Job assignments, definition syncs (marketplace installs), configuration updates | LOW |
| **Never crosses** | Prompts, LLM responses, tool inputs/outputs, conversation history, customer data | HIGH |

### Definition Lifecycle: Authored Centrally, Deployed to Edge

Definitions (agents, skills, tools, workflows) are authored in the management plane and deployed to customer data planes:

- **Draft** — Being authored in management UI. Not visible to any customer environment.
- **Published** — In the central registry, versioned (semver), ready to deploy.
- **Deployed** — Synced to a customer's Data Plane Node. Workers load definitions locally. No runtime dependency on central cloud.

If the central platform goes down, deployed definitions continue running on the last synced version.

**Config/secrets split for deployed definitions:**

Definitions are templates. Sensitive configuration (API keys, internal URLs) stays exclusively in the customer's environment:

```
Publisher defines (in registry):          Customer provides (at install time):
  name: "query_crm"                        config_overrides:
  inputSchema: { ... }                       CRM_URL: "https://crm.acme.internal"
  type: "http"                               CRM_TOKEN: vault://secrets/crm-api-key
  configTemplate:
    url: "{{CRM_URL}}/api/query"
    headers:
      Authorization: "Bearer {{CRM_TOKEN}}"
```

Breaking template changes (new required variables, changed semantics) require a semver major version bump.

---

## Marketplace

### Overview

The platform includes a curated marketplace for sharing agents, skills, tools, and workflow definitions across tenants. Marketplace items are published by the platform team and verified partners.

### Publishers

Only two publisher types (for now):

- **Platform** — First-party definitions maintained by us
- **Verified Partners** — Third-party publishers who pass a review/certification process

Trust is enforced at the publisher level. All marketplace items are reviewed before publishing. This may expand to tenant-published items in the future, but v1 prioritizes trust and quality.

### Marketplace Listings

A listing is a published definition with semver versioning:

```
Listing:
  id: uuid
  publisher_id: uuid (references publisher)
  type: 'agent' | 'skill' | 'tool' | 'workflow'
  name: string (unique per publisher)
  description: string
  category: string
  definition: JSONB (the full definition payload — schema depends on type)
```

```
Listing Version:
  id: uuid
  listing_id: uuid
  version: string (semver, e.g., "2.1.3")
  definition: JSONB (the definition at this version)
  changelog: text
  published_at: timestamptz
```

### Installations (Reference by Version)

A tenant installs a marketplace listing at a semver range:

```
Installation:
  id: uuid
  tenant_id: uuid
  listing_id: uuid
  version_constraint: string (semver range, e.g., "^2.0.0", "~2.1.0", "2.1.3")
  resolved_version: string (currently resolved version, e.g., "2.1.3")
  config_overrides: JSONB (tenant-specific config — secrets refs, endpoint URLs)
  installed_at: timestamptz
  updated_at: timestamptz
```

**Semver resolution** (follows npm/Cargo conventions):
- `2.1.3` — pinned to exact version
- `^2.0.0` — compatible updates (any 2.x.x)
- `~2.1.0` — patch updates only (2.1.x)

When a publisher releases a new version, tenants on compatible ranges resolve to the new version on next sync. Pinned tenants stay put.

### Forking

A tenant can fork any installed marketplace item, creating a tenant-owned copy:

```
Fork:
  - Copies the definition at the resolved version into the tenant's own definitions table
  - Sets forked_from: { listing_id, version } for provenance tracking
  - The copy is now fully tenant-owned — modifiable, independent of upstream
  - No automatic updates from the marketplace
  - The forked_from reference is informational only (for audit/provenance)
```

### Three Definition Origins

The router and runtime see all definitions uniformly. Origin is management-plane metadata:

| Origin | Stored where | Updatable by | Gets marketplace updates |
|--------|-------------|-------------|--------------------------|
| **Marketplace (referenced)** | Installation record → resolved listing version | Publisher (new versions) | Yes (within semver range) |
| **Forked** | Tenant's definition table (with `forked_from`) | Tenant | No (frozen at fork point) |
| **Custom** | Tenant's definition table (no `forked_from`) | Tenant | N/A |

### Marketplace and the AI Router

The AI Router does not need to know about marketplace vs custom vs forked. It queries "all active definitions available to this tenant" which includes:
1. Definitions from installed marketplace listings (at resolved versions)
2. Forked definitions owned by the tenant
3. Custom definitions created by the tenant

The management plane resolves marketplace references before the control plane sees them.

### Trust Model

- All marketplace items are reviewed before publishing (verified publishers only)
- System prompts, tool schemas, and capability declarations are visible to tenants before installation
- Tool config templates declare what secrets/endpoints they need — no hidden access
- Tenants can inspect any installed item's full definition
- Fork-then-modify is always available as an escape hatch