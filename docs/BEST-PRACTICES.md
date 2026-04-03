# Best Practices

> Conventions extracted from the actual codebase. Update this file when patterns change.

## Provider Abstraction

- All LLM providers implement the `Provider` interface (`src/providers/types.ts`)
- Providers handle SDK translation only — no business logic in adapters
- Use `createProviderForAgent()` factory to instantiate providers from agent definitions
- Provider-specific SDK types must not leak beyond the adapter file
- Both `chat()` (sync) and `stream()` (async generator) methods are required

## Tool System

- Tool definitions live in the database (`toolDefinitions` table), not hardcoded
- Two tool types: `http` (API calls with template substitution) and `builtin` (code-level)
- Tools are loaded dynamically per agent via `loadToolsForAgent()`
- Tool input schemas use JSON Schema format for LLM compatibility
- HTTP tools use `{{argName}}` template syntax for URL/body substitution
- All tool execution is sandboxed: input validation, permission checks, audit logging

## Database Conventions

- All resources are scoped to a tenant (`tenantId` column on every table)
- Use Drizzle ORM for all database access — raw `sql` templates only where Drizzle lacks native support (e.g., pgvector cosine distance)
- Schema lives in `src/db/schema.ts`; migrations via `drizzle-kit push`
- Resource lifecycle: `draft` → `active` → `deprecated`
- JSONB columns for flexible data (workflow steps, tool config, execution I/O)
- Seed data is idempotent — uses `onConflictDoNothing()`

## API Patterns

- All routes live under `/api/v1/` with RESTful resource naming
- Tenant context extracted via `tenantMiddleware` (reads `X-Tenant-ID`, `X-User-ID` headers)
- Input validation with Zod schemas at route boundaries (`zValidator('json', schema)`)
- Custom error classes (`NotFoundError`, `ValidationError`) mapped to HTTP status in middleware
- CRUD follows a consistent pattern: POST create, GET list/detail, PUT update, PATCH status

## Streaming Architecture

- Streaming uses Server-Sent Events (SSE) over POST requests
- Agent execution emits `AgentEvent` types: `text_delta`, `tool_call`, `tool_result`, `budget_update`, `loop_complete`, `done`, `error`
- All terminal events (`done`, `error`, `loop_complete`) include a `stopReason` field
- Workflow execution emits `WorkflowEvent` types: `workflow_started`, `step_*`, `workflow_completed`
- Async generators (`AsyncGenerator<Event>`) are the internal streaming primitive
- The UI parses SSE manually (not EventSource API) to support POST with request bodies

## Error Handling

- Custom error classes for expected failures: `NotFoundError`, `ValidationError`, `PermissionDeniedError`, `ExecutionTimeoutError`, `TokenBudgetExhaustedError`, `ToolValidationError`, `ToolPermissionDeniedError`
- Global error handler middleware maps error types to HTTP status codes
- Throw exceptions only for truly unexpected errors
- Validate at system boundaries (API input); trust internal code
- Every execution ends with a structured `StopReason` for observability

## Testing

- Use Bun's built-in test runner (`bun test`)
- Unit tests colocated in `__tests__/` directories next to source
- Test via direct class instantiation; mock dependencies via constructor injection
- Hono route tests use `app.request()` for integration testing
- No database tests currently — all DB access is mocked or skipped

## Naming & Organization

- Files: `kebab-case.ts`
- Functions: `camelCase`
- Types/Interfaces: `PascalCase`
- Constants: `UPPER_SNAKE_CASE`
- One `types.ts` per module for shared contracts
- Validation schemas in `src/shared/schemas.ts`

## React UI

- Functional components with hooks — no class components
- State management via `useReducer` (no external library)
- Discriminated union types for all event/action types
- Tailwind CSS v4 with custom design tokens in `index.css`
- Components under 100 lines; extract sub-components when growing
- API client isolated in `ui/src/api/client.ts`

## Execution Safeguards

- Token budget with graceful wrap-up at 80%, hard limit at 100% (`src/execution/token-budget.ts`)
- Tool sandbox validates inputs, enforces permissions, logs audit trail (`src/execution/tool-sandbox.ts`)
- Crash recovery reaper runs at startup to clean up stale executions (`src/execution/reaper.ts`)
- Execution metrics collected automatically on completion (`src/execution/metrics-collector.ts`)

## Known Issues / Tech Debt

1. **No integration tests** — database layer has no test coverage
2. **Silent descriptor generation failures** — descriptor generation on resource CRUD runs in the background with `.catch()` logging; failures don't surface to the API caller
3. **No conversation history query API** — agent executions store messages as JSONB but there's no endpoint to fetch conversation by executionId
