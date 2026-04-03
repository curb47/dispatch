# Execution Metrics

> **Status:** Future — not yet implemented

Per-execution metrics capturing cost (token usage), reliability (success/failure with categorization), and performance (duration, iterations, tool calls). Stored in a dedicated `execution_metrics` table, written once when an execution completes. Provides the data layer for understanding the true value of agents and workflows: what they cost, how reliably they work, and where time is spent.

Complements [Phase 9: Audit Logger](audit-observability.md) — audit events are granular, append-only logs for debugging and tracing; execution metrics are pre-aggregated summaries optimized for dashboards and cost analysis.

---

### Phase 10: Execution Metrics

#### Schema

**File: `src/db/schema.ts`** (add to existing)

```typescript
export const executionMetrics = pgTable('execution_metrics', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),

  // What ran
  executionType: text('execution_type').notNull(),          // 'agent' | 'workflow'
  executionId: uuid('execution_id').notNull(),              // FK to agent_executions or workflow_executions
  definitionId: uuid('definition_id').notNull(),            // FK to agent_definitions or workflow_definitions
  definitionName: text('definition_name').notNull(),        // Denormalized for query convenience

  // Cost — token counts as the cost proxy
  totalInputTokens: integer('total_input_tokens').notNull().default(0),
  totalOutputTokens: integer('total_output_tokens').notNull().default(0),
  totalTokens: integer('total_tokens').notNull().default(0),

  // Reliability
  status: text('status').notNull(),                         // 'completed' | 'failed' | 'timed_out' | 'cancelled'
  errorCategory: text('error_category'),                    // null on success; categorized on failure
  errorMessage: text('error_message'),                      // raw error string on failure

  // Performance
  durationMs: integer('duration_ms').notNull(),             // wall-clock time (completedAt - startedAt)
  iterationCount: integer('iteration_count').notNull(),     // agent loop iterations
  toolCallCount: integer('tool_call_count').notNull(),      // total tool invocations

  // Workflow-specific (null for agent executions)
  stepCount: integer('step_count'),                         // total steps in workflow
  stepMetrics: jsonb('step_metrics'),                       // per-step breakdown (see StepMetrics below)

  // Metadata
  providerId: text('provider_id').notNull(),                // 'anthropic' | 'openai' | 'gemini'
  model: text('model').notNull(),                           // model used for execution
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_metrics_tenant').on(table.tenantId),
  index('idx_metrics_definition').on(table.executionType, table.definitionId),
  index('idx_metrics_created').on(table.createdAt),
  index('idx_metrics_status').on(table.tenantId, table.status),
]);
```

#### Types

**File: `src/execution/metrics-types.ts`**

```typescript
/** Per-step metrics for workflow executions. Stored as JSONB in stepMetrics. */
interface StepMetrics {
  stepId: string;
  stepName: string;
  stepType: 'agent' | 'approval';
  status: 'completed' | 'failed' | 'skipped';
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  toolCallCount: number;
  iterationCount: number;
  agentDefinitionId?: string;       // agent steps only
  errorMessage?: string;            // failed steps only
}

/** Error categories for failure taxonomy. */
type ErrorCategory =
  | 'provider_error'               // LLM API returned an error (rate limit, server error)
  | 'tool_error'                   // tool execution failed (HTTP timeout, bad response)
  | 'timeout'                      // execution exceeded timeoutMs
  | 'max_iterations'               // hit maxIterations without completing
  | 'approval_rejected'            // user rejected an approval step
  | 'validation_error'             // input/output schema validation failed
  | 'internal_error';              // unexpected platform error

/** The data collected during execution and written to execution_metrics. */
interface ExecutionMetricsRecord {
  tenantId: string;
  executionType: 'agent' | 'workflow';
  executionId: string;
  definitionId: string;
  definitionName: string;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  status: 'completed' | 'failed' | 'timed_out' | 'cancelled';
  errorCategory: ErrorCategory | null;
  errorMessage: string | null;
  durationMs: number;
  iterationCount: number;
  toolCallCount: number;
  stepCount: number | null;
  stepMetrics: StepMetrics[] | null;
  providerId: string;
  model: string;
}
```

#### Token Capture

Providers already return token usage in their responses — it's just not extracted. Each provider needs a small change to yield a `usage` event at the end of the stream.

**StreamEvent extension** — add to `src/providers/types.ts`:

```typescript
// Add to the existing StreamEvent type:
interface StreamEvent {
  type: string;
  content?: string;
  toolCall?: ToolCall;
  metadata?: Record<string, unknown>;
  usage?: { inputTokens: number; outputTokens: number };  // new
}
```

**Anthropic** (`src/providers/anthropic.ts`): After the stream completes, the Anthropic SDK exposes `stream.finalMessage()` which includes `usage.input_tokens` and `usage.output_tokens`. Yield a `usage` event before the `done` event.

**OpenAI** (`src/providers/openai.ts`): The final chunk includes `usage.prompt_tokens` and `usage.completion_tokens` when `stream_options: { include_usage: true }` is set. Yield a `usage` event.

**Gemini** (`src/providers/gemini.ts`): The response includes `usageMetadata.promptTokenCount` and `usageMetadata.candidatesTokenCount`. Yield a `usage` event.

#### Metrics Collector

**File: `src/execution/metrics-collector.ts`**

The collector accumulates metrics during execution and writes a single row when the execution completes.

```typescript
interface MetricsCollector {
  /** Record token usage from a single provider call. Called per iteration. */
  recordTokenUsage(input: number, output: number): void;

  /** Record a tool invocation. */
  recordToolCall(): void;

  /** Record an iteration completing. */
  recordIteration(): void;

  /** For workflows: record per-step metrics. */
  recordStepComplete(step: StepMetrics): void;

  /** Finalize and persist to execution_metrics table. */
  flush(status: string, error?: { category: ErrorCategory; message: string }): Promise<void>;
}
```

Integration points:
- `executor.ts` → create a `MetricsCollector` in `prepareExecution()`, pass it through the stream loop
- `stream-agent.ts` → call `recordIteration()` at end of each loop, `recordToolCall()` per tool invocation, `recordTokenUsage()` when a `usage` event is received
- `workflow-runner.ts` → call `recordStepComplete()` after each step, `flush()` on workflow completion or failure
- `executor.ts` → call `flush()` in the completion and error handlers of `executeAgentStream()`

#### Error Categorization

Errors are categorized at the point of failure. The `categorizeError` helper inspects the error to assign a category:

```typescript
function categorizeError(err: unknown): { category: ErrorCategory; message: string } {
  if (err instanceof ExecutionTimeoutError) {
    return { category: 'timeout', message: err.message };
  }
  if (err instanceof Error && err.message.includes('maximum tool iterations')) {
    return { category: 'max_iterations', message: err.message };
  }
  if (err instanceof Error && err.message.includes('rate_limit')) {
    return { category: 'provider_error', message: err.message };
  }
  // ... additional patterns for tool_error, validation_error, etc.
  return { category: 'internal_error', message: String(err) };
}
```

#### Aggregate Queries

These queries power dashboards and reports. All scoped to `tenant_id`.

**Cost per workflow/agent (last 30 days):**

```sql
SELECT
  definition_name,
  execution_type,
  COUNT(*) AS run_count,
  AVG(total_tokens) AS avg_tokens,
  SUM(total_tokens) AS total_tokens,
  AVG(duration_ms) AS avg_duration_ms
FROM execution_metrics
WHERE tenant_id = $1
  AND created_at > NOW() - INTERVAL '30 days'
GROUP BY definition_name, execution_type
ORDER BY total_tokens DESC;
```

**Success rate by definition:**

```sql
SELECT
  definition_name,
  COUNT(*) AS total_runs,
  COUNT(*) FILTER (WHERE status = 'completed') AS successes,
  ROUND(
    COUNT(*) FILTER (WHERE status = 'completed')::numeric / COUNT(*) * 100, 1
  ) AS success_rate,
  COUNT(*) FILTER (WHERE status = 'failed') AS failures,
  COUNT(*) FILTER (WHERE status = 'timed_out') AS timeouts
FROM execution_metrics
WHERE tenant_id = $1
  AND created_at > NOW() - INTERVAL '30 days'
GROUP BY definition_name
ORDER BY success_rate ASC;
```

**Failure taxonomy:**

```sql
SELECT
  error_category,
  COUNT(*) AS occurrences,
  ARRAY_AGG(DISTINCT definition_name) AS affected_definitions
FROM execution_metrics
WHERE tenant_id = $1
  AND status != 'completed'
  AND created_at > NOW() - INTERVAL '7 days'
GROUP BY error_category
ORDER BY occurrences DESC;
```

**Workflow step bottlenecks** (uses JSONB):

```sql
SELECT
  definition_name,
  step->>'stepName' AS step_name,
  AVG((step->>'durationMs')::int) AS avg_step_duration_ms,
  AVG((step->>'inputTokens')::int + (step->>'outputTokens')::int) AS avg_step_tokens
FROM execution_metrics,
  jsonb_array_elements(step_metrics) AS step
WHERE tenant_id = $1
  AND execution_type = 'workflow'
  AND created_at > NOW() - INTERVAL '30 days'
GROUP BY definition_name, step->>'stepName'
ORDER BY avg_step_duration_ms DESC;
```

#### API Endpoints

**File: `src/api/routes/metrics.ts`**

```typescript
// GET /api/v1/metrics/summary
// Query params: days (default 30), executionType (optional: 'agent' | 'workflow')
// Returns: per-definition summary (run count, avg tokens, success rate, avg duration)

// GET /api/v1/metrics/failures
// Query params: days (default 7)
// Returns: failure taxonomy with counts and affected definitions

// GET /api/v1/metrics/definitions/:id
// Returns: detailed metrics for a specific agent or workflow definition
// Includes: time series of runs, step-level breakdown (workflows), error history
```

#### Backfilling Existing Token Columns

The existing `agentExecutions.totalInputTokens` and `totalOutputTokens` columns should also be populated alongside `execution_metrics`. This keeps the inline data available for simple queries while `execution_metrics` provides the richer view. Update the `executeAgentStream` completion handler in `executor.ts` to write token totals when finalizing the execution record.
