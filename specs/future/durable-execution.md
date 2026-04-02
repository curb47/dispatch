# Durable Execution

> **Status:** Future — not yet implemented

Checkpoint/resume execution with an EventBus for real-time event fan-out, background tasks that run independently of SSE connections, and crash recovery. After each iteration of the agentic loop, full state is checkpointed to PostgreSQL so executions survive process restarts and can be resumed from the last checkpoint.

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
