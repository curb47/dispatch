# Advanced Workflow Orchestration

## Context

Dispatch's workflow engine currently supports sequential DAG execution: agent steps run in topological order (respecting `dependsOn`), approval steps pause for user input, and prior step outputs are passed as context to downstream steps. This spec extends the engine to support **parallel execution, conditional branching, loops, and agent-to-agent messaging** — enabling true multi-agent coordination.

**Current state**: Workflows support two step types (`agent` and `approval`), sequential execution via topological sort, and durable state with pause/resume for approval gates.

**Target state**: Six step types with concurrent execution, control flow primitives, and inter-agent communication. Plus a visual workflow builder UI for the new step types.

**Prerequisites**: The Management UI spec (specs/future/management-ui.md) should be implemented first — specifically the basic Workflow Builder UI (Phase 5), which this spec extends.

---

## Phase 1: Orchestration Engine Upgrades (Backend)

### New Step Types

```typescript
// src/execution/workflow-types.ts — expanded

type WorkflowStep =
  | AgentWorkflowStep       // existing
  | ApprovalWorkflowStep    // existing
  | ConditionalStep         // NEW
  | LoopStep                // NEW
  | ParallelGroupStep       // NEW
  | MessageStep;            // NEW (agent-to-agent)

interface ConditionalStep extends BaseStep {
  type: 'conditional';
  config: {
    /** Expression evaluated against prior step outputs */
    condition: string;
    /** Step IDs to run if condition is true */
    thenSteps: string[];
    /** Step IDs to run if condition is false */
    elseSteps: string[];
  };
}

interface LoopStep extends BaseStep {
  type: 'loop';
  config: {
    /** Step IDs to repeat */
    bodySteps: string[];
    /** Max iterations to prevent infinite loops */
    maxIterations: number;
    /** Condition evaluated after each iteration — loop continues while true */
    whileCondition: string;
  };
}

interface ParallelGroupStep extends BaseStep {
  type: 'parallel';
  config: {
    /** Step IDs to run concurrently */
    branchSteps: string[];
    /** 'all' = wait for all, 'any' = first to complete wins */
    joinStrategy: 'all' | 'any';
  };
}

interface MessageStep extends BaseStep {
  type: 'message';
  config: {
    /** Agent that sends the message */
    fromAgentId: string;
    /** Agent that receives and responds */
    toAgentId: string;
    /** Template for the message content */
    messageTemplate: string;
  };
}
```

### Files to Create/Modify

| File | Change |
|------|--------|
| `src/execution/workflow-types.ts` | Add new step type interfaces |
| `src/execution/workflow-runner.ts` | Add step type handlers in `runStepsFrom` |
| `src/execution/parallel-runner.ts` | **NEW**: `Promise.allSettled` based parallel step executor |
| `src/execution/condition-evaluator.ts` | **NEW**: Safe predicate evaluator (pattern matching, no arbitrary code execution) |
| `src/execution/workflow-events.ts` | Add events for new step types |
| `src/shared/schemas.ts` | Extend `createWorkflowSchema` with new step configs |
| `src/db/schema.ts` | No change — steps are already JSONB, schema-flexible |

---

### Parallel Execution Design

```
Steps: [A] -> [B, C] (parallel) -> [D]

Current: A -> B -> C -> D  (sequential, wastes time)
New:     A -> [B | C] -> D  (B and C run concurrently)
```

**Implementation**:
- `ParallelGroupStep` contains `branchSteps: ['B', 'C']`
- `parallel-runner.ts` calls `Promise.allSettled` on `executeAgentStream` for each branch
- Events from concurrent branches are interleaved, each tagged with their `stepId`
- All outputs are collected and passed as combined context to downstream step D
- `joinStrategy: 'all'` waits for every branch; `'any'` cancels remaining branches when the first completes

**New events**:
```typescript
| { type: 'parallel_started'; stepId: string; branchCount: number }
| { type: 'parallel_branch_completed'; stepId: string; branchStepId: string }
| { type: 'parallel_completed'; stepId: string }
```

---

### Conditional Branching Design

```
Steps: [A] -> [Condition] -> (then: [B]) / (else: [C]) -> [D]
```

**Implementation**:
- `ConditionalStep` checks `condition` against `stepOutputs`
- Conditions are simple structured predicates, NOT arbitrary code execution
- Supported operators: `contains`, `equals`, `not_equals`, `gt`, `lt`, `regex_match`, `is_empty`
- Example: `"steps.check_weather.output contains 'rain'"`
- `condition-evaluator.ts` parses and evaluates these safely via pattern matching
- Selects `thenSteps` or `elseSteps`, skips the other branch entirely
- Downstream step D runs after whichever branch completed

**New events**:
```typescript
| { type: 'condition_evaluated'; stepId: string; result: boolean; reasoning: string }
| { type: 'branch_selected'; stepId: string; branch: 'then' | 'else'; stepIds: string[] }
```

---

### Loop Design

```
Steps: [A] -> [Loop: body=[B,C], while="not approved"] -> [D]
```

**Implementation**:
- `LoopStep` runs `bodySteps` repeatedly
- After each iteration, checks `whileCondition` via same predicate evaluator
- Hard cap via `maxIterations` (default 5, max 20) to prevent infinite loops
- Each iteration's output accumulates (prior iterations available as context)
- Loop step's final output is the output of the last iteration

**New events**:
```typescript
| { type: 'loop_iteration_started'; stepId: string; iteration: number }
| { type: 'loop_iteration_completed'; stepId: string; iteration: number; output: string }
| { type: 'loop_completed'; stepId: string; totalIterations: number }
```

---

### Agent-to-Agent Messaging Design

```
Steps: [A runs] -> [Message: A->B "review this output"] -> [B responds] -> [D]
```

**Implementation**:
- `MessageStep` creates a synthetic conversation between two agents
- `fromAgentId`'s prior output (or the `messageTemplate` with variable substitution) becomes the user input for `toAgentId`
- `toAgentId` runs a full agent execution with that input
- Both the sent message and the response are stored in `stepOutputs`
- This enables patterns like: researcher drafts -> reviewer critiques -> researcher revises

**New events**:
```typescript
| { type: 'message_sent'; stepId: string; fromAgent: string; toAgent: string }
| { type: 'message_received'; stepId: string; fromAgent: string; response: string }
```

---

## Phase 2: Visual Workflow Builder (UI Upgrade)

After the backend supports the new step types, upgrade the workflow builder UI to expose them.

### Wireframe: Enhanced Step Builder

```
+------------------------------------------------------+
|  v STEPS                                             |
|                                                      |
|  +-- STEP 1: Check Weather ---------- Agent -- [x]+  |
|  | ...                                            |  |
|  +------------------------------------------------+  |
|       |                                              |
|       v                                              |
|  +-- STEP 2: Parallel Research --- Parallel -- [x]+  |
|  | Join: (*) Wait for all  ( ) First wins         |  |
|  |                                                |  |
|  | +-- Branch A ------+  +-- Branch B ------+     |  |
|  | | hotel-agent     |  | flight-agent    |     |  |
|  | | Find hotels...  |  | Find flights...|     |  |
|  | +----------------+  +----------------+     |  |
|  | [+ Add Branch]                                 |  |
|  +------------------------------------------------+  |
|       |                                              |
|       v                                              |
|  +-- STEP 3: Check Budget --- Conditional ---- [x]+  |
|  | If: total_cost < budget                        |  |
|  |   Then -> Book Everything (step 4a)            |  |
|  |   Else -> Suggest Alternatives (step 4b)       |  |
|  +------------------------------------------------+  |
|       |                                              |
|       v                                              |
|  +-- STEP 4: Review Loop ------- Loop -------- [x]+  |
|  | Max iterations: [3]                            |  |
|  | Continue while: "user says 'revise'"           |  |
|  | Body: [reviewer-agent] -> [approval]           |  |
|  +------------------------------------------------+  |
|                                                      |
|  [+ Agent] [+ Approval] [+ Parallel] [+ Condition]  |
|  [+ Loop]  [+ Message]                               |
|                                                      |
+------------------------------------------------------+
```

### Files

| File | Purpose |
|------|---------|
| `ui/src/components/admin/workflows/step-card-parallel.tsx` | Parallel group config: branch list, join strategy |
| `ui/src/components/admin/workflows/step-card-conditional.tsx` | If/then/else config: condition builder, branch selectors |
| `ui/src/components/admin/workflows/step-card-loop.tsx` | Loop config: body steps, max iterations, while condition |
| `ui/src/components/admin/workflows/step-card-message.tsx` | Message config: from/to agent selectors, message template |
| `ui/src/components/admin/workflows/workflow-step-builder.tsx` | **MODIFY**: Add new step type buttons, render new card types |

### Workflow Progress UI Updates

The existing `WorkflowProgress.tsx` component in the chat view also needs updates to render the new event types (parallel branches, condition results, loop iterations, messages).

| File | Change |
|------|--------|
| `ui/src/components/WorkflowProgress.tsx` | Handle new event types in the step rendering |
| `ui/src/chat-reducer.ts` | Add reducer cases for new workflow events |
| `ui/src/types.ts` | Add new event type definitions |

---

## Implementation Order

```
Phase 1: Orchestration Engine (backend)
  1a. New step type definitions (workflow-types.ts)
  1b. Condition evaluator (condition-evaluator.ts)
  1c. Parallel runner (parallel-runner.ts)
  1d. Extend workflow-runner.ts with new step handlers
  1e. New workflow events (workflow-events.ts)
  1f. Schema updates (schemas.ts)

Phase 2: Visual Workflow Builder (frontend)
  2a. New step card components
  2b. Update step builder with new step types
  2c. Update workflow progress for new events
```

---

## Verification

1. **Phase 1 — Backward compat**: Run the existing `trip-advisor-workflow` (agent -> agent -> approval -> agent). Verify it still works unchanged.
2. **Phase 1 — Parallel**: Create a workflow with a parallel step containing two agent branches. Verify both run concurrently and their outputs merge for the next step.
3. **Phase 1 — Conditional**: Create a workflow where a condition step checks the output of a prior agent step and routes to one of two branches.
4. **Phase 1 — Loop**: Create a workflow with a loop step that iterates until a condition is met. Verify the max iterations cap works.
5. **Phase 1 — Message**: Create a workflow where agent A produces output, a message step sends it to agent B for review, and agent B's response feeds the next step.
6. **Phase 2**: Build a workflow in the UI using all new step types. Execute it via the chat view. Verify events stream correctly and the WorkflowProgress component renders all step types.

### Key Existing Files Referenced

- Workflow engine: `src/execution/workflow-runner.ts`, `workflow-types.ts`, `workflow-events.ts`
- Agent execution: `src/execution/executor.ts`, `stream-agent.ts`
- Schemas: `src/shared/schemas.ts`
- UI workflow progress: `ui/src/components/WorkflowProgress.tsx`
- UI state: `ui/src/chat-reducer.ts`
- UI types: `ui/src/types.ts`
