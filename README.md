# Dispatch

An AI agent execution platform built in TypeScript. Define agents, tools, and workflows in a database — then run them via a streaming REST API or chat UI. Supports Anthropic Claude, OpenAI GPT, and Google Gemini.

```
┌──────────────┐     SSE      ┌──────────────────┐     ┌────────────────────┐
│   React UI   │ ◄──────────► │   Hono API       │────►│  Execution Engine  │
│  (Vite/TW)   │  streaming   │  /api/v1/*        │     │  agent + workflow  │
└──────────────┘              └──────────────────┘     └─────────┬──────────┘
                                       │                          │
                               ┌───────▼──────┐        ┌─────────▼──────────┐
                               │    Router    │        │      Providers     │
                               │ LLM routing  │        │  Anthropic · OpenAI│
                               └──────────────┘        │  Gemini            │
                                                        └────────────────────┘
```

## Features

- **Multi-provider** — Anthropic Claude, OpenAI GPT, Google Gemini. Swap per-agent via config, not code.
- **Tool calling** — HTTP tools defined in the database with URL templates. The agent loop calls them automatically.
- **Auto-routing** — Send a query without specifying an agent; the router picks the best match using LLM reasoning.
- **Workflow engine** — Define multi-step workflows in the DB. Steps can depend on prior outputs and pause for human approval.
- **Real-time streaming** — Every execution streams via SSE. Tool calls appear inline as they happen.
- **Semantic routing** — Background descriptor indexing (pgvector) enables embedding-based routing at scale.
- **Tenant-scoped** — All resources are tenant-scoped with draft/active/deprecated lifecycle management.

## Quick Start

**Prerequisites:** Bun, Docker

```bash
# 1. Install dependencies
bun install

# 2. Configure environment
cp .env.example .env
# Edit .env — add API keys for the providers you want to use

# 3. Start PostgreSQL
bun run db:up

# 4. Apply schema
bun run db:migrate

# 5. Seed demo agents, tools, and workflows
bun run db:seed

# 6. Generate semantic routing embeddings
bun run db:seed-descriptors

# 7. Start the API server  (default: port 3100)
bun run dev

# 8. Start the UI  (default: port 5173, in a separate terminal)
cd ui && bun dev
```

Open http://localhost:5173 and start chatting.

## Demo Scenarios

### Auto-routing
Select **Auto** in the UI and type any of these — the router picks the right agent:

| Query | Routes to |
|-------|-----------|
| `what's the weather in Tokyo?` | `weather-agent` (OpenAI + wttr.in HTTP tool) |
| `what does ephemeral mean?` | `dictionary-agent` (OpenAI + dictionary API) |
| `what is 1234 * 5678?` | `math-agent` (OpenAI, pure reasoning) |
| `tell me a joke` | `joke-agent` (OpenAI + joke API) |
| `review this code: ...` | `code-reviewer-agent` (Gemini 2.5 Flash) |

### Workflow with Approval Gate
Select `trip-advisor-workflow` in the UI:
1. **Check Weather** — weather-agent fetches conditions for the city
2. **Suggest Activities** — advisor-agent recommends restaurants and activities
3. **Confirm Bookings** ← *pauses for human input*
4. **Book Selected Items** — booking-agent calls the reservation API for each selection

### Three Providers, One Interface
Each agent is configured with a `providerId` (`anthropic`, `openai`, or `gemini`) and `model`. The execution engine uses the same interface regardless of provider.

## Project Structure

```
dispatch/
├── index.ts                    # CLI entry point (standalone agent loop)
├── src/
│   ├── api/
│   │   ├── server.ts           # Hono app setup, routes, middleware
│   │   ├── middleware/         # Tenant extraction, error handling
│   │   └── routes/             # agents, skills, tools, workflows, execute, metrics
│   ├── db/
│   │   ├── schema.ts           # Drizzle schema (all tables)
│   │   ├── seed.ts             # Demo data (agents, tools, workflow)
│   │   └── seed-descriptors.ts # Backfill semantic routing embeddings
│   ├── execution/
│   │   ├── executor.ts         # Sync + streaming agent execution
│   │   ├── stream-agent.ts     # Core streaming loop
│   │   ├── workflow-runner.ts  # Multi-step workflow execution
│   │   ├── tool-loader.ts      # DB → ToolRegistry loader
│   │   ├── tool-sandbox.ts     # Input validation, permission enforcement, audit
│   │   ├── token-budget.ts     # Token usage tracking with graceful wrap-up
│   │   ├── stop-reasons.ts     # Structured stop reason taxonomy
│   │   ├── metrics-collector.ts # Pre-aggregated execution metrics
│   │   ├── reaper.ts           # Crash recovery for stale executions
│   │   └── provider-factory.ts # Instantiate providers from agent config
│   ├── providers/
│   │   ├── types.ts            # Provider, Message, StreamEvent interfaces
│   │   ├── anthropic.ts        # Anthropic Claude adapter
│   │   ├── openai.ts           # OpenAI GPT adapter
│   │   └── gemini.ts           # Google Gemini adapter
│   ├── router/
│   │   ├── router.ts           # Brute-force LLM router (default)
│   │   ├── routing-pipeline.ts # Semantic pipeline (query expand → vector search → rerank)
│   │   ├── descriptor-generator.ts  # Generates + stores pgvector embeddings
│   │   └── descriptor-service.ts    # Factory for DescriptorGenerator
│   ├── skills/
│   │   ├── skill-loader.ts     # Filesystem skill discovery and loading
│   │   └── types.ts            # FilesystemSkill, SkillFrontmatter
│   └── tools/
│       ├── types.ts            # Tool interface
│       ├── registry.ts         # In-memory tool registry
│       └── calculator.ts       # Math expression tool (CLI mode)
├── ui/                         # React 19 + Vite + Tailwind CSS v4
│   └── src/
│       ├── App.tsx             # Root component, routing, theme management
│       ├── chat-reducer.ts     # useReducer state for chat + workflows
│       ├── api/                # SSE fetch wrappers, admin CRUD client
│       └── components/         # Chat, admin panel (agents, tools, skills, workflows, metrics)
├── docs/
│   ├── ARCHITECTURE.md         # System architecture and extension guides
│   └── BEST-PRACTICES.md      # Conventions extracted from the codebase
└── specs/
    ├── implemented/            # Completed feature specs
    └── future/                 # Planned feature specs
```

## Commands

```bash
# Development
bun run dev               # API server with hot reload (port 3100)
bun run start:cli         # Run the standalone CLI agent

# Database
bun run db:up             # Start PostgreSQL via Docker Compose
bun run db:down           # Stop PostgreSQL
bun run db:reset          # Drop and recreate the database
bun run db:migrate        # Apply schema (drizzle-kit push)
bun run db:seed           # Seed demo agents, tools, and workflows
bun run db:seed-descriptors  # Generate semantic routing embeddings
bun run db:studio         # Open Drizzle Studio (DB GUI)

# Testing
bun test                  # Run all tests
bun test --watch          # Watch mode
```

## Configuration

### Changing Ports

If the default ports conflict with other local services:

```bash
# Run API on a different port
PORT=8100 bun run dev

# Run UI on a different port and point to the new API port
cd ui
VITE_PORT=8101 VITE_API_PORT=8100 bun dev
```

For convenience, you can add these to your `.env` file:
```bash
PORT=8100
```

Then set UI vars at runtime:
```bash
cd ui && VITE_PORT=8101 VITE_API_PORT=8100 bun dev
```

## Environment Variables

```bash
# LLM Providers (add keys for providers you use)
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
GEMINI_API_KEY=...

# Platform agent (used for auto-routing decisions)
PLATFORM_AGENT_PROVIDER=anthropic
PLATFORM_AGENT_MODEL=claude-haiku-4-5-20251001

# Embeddings (Ollama — used for semantic routing index)
OLLAMA_BASE_URL=http://localhost:11434
EMBEDDING_MODEL=nomic-embed-text
EMBEDDING_DIMENSIONS=768

# Database
DATABASE_URL=postgresql://agent_platform:localdev@localhost:5432/agent_platform
POSTGRES_PASSWORD=localdev

# Server
PORT=3100
LOG_LEVEL=debug
```

## Architecture

See [ARCHITECTURE.md](docs/ARCHITECTURE.md) for a full breakdown of layers, message flow, routing strategies, and extension guides.

## Best Practices

See [BEST-PRACTICES.md](docs/BEST-PRACTICES.md) for project-specific coding conventions, patterns, and style guidelines.