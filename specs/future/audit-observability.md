# Audit Logger and Execution Tracer

> **Status:** Future — not yet implemented

Structured audit logging with buffered batch writes, execution trace trees built via recursive CTEs, and prompt cache observability metrics. Provides the foundation for monitoring agent behavior, debugging multi-agent delegation chains, and tracking cache hit ratios over time.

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
