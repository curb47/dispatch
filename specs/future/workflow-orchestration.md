# Visual Workflow Canvas & Parallel Orchestration

## Context

Dispatch's workflow engine currently supports **sequential DAG execution**: agent steps run one at a time in topological order, approval steps pause for user input, and prior step outputs pass as context to downstream steps. The management UI (Phase 5) implemented a linear card-based step builder.

This spec replaces the card-based builder with a **visual node-graph canvas** (similar to n8n, Retool Workflows, or Prefect) and upgrades the backend to support **parallel execution, conditional branching, and new node types** that the visual model implies.

**Current state**:
- Two step types: `agent` and `approval`
- Steps stored as flat JSONB array with `dependsOn` references
- Sequential execution via topological sort (no concurrency)
- No spatial/position data — steps are rendered linearly
- Card-based form builder in the admin UI

**Target state**:
- Six node types: trigger, agent, approval, conditional, parallel, message
- Nodes stored with canvas position (`x`, `y`) for spatial layout
- Concurrent execution of independent branches
- Visual canvas editor with draggable nodes, bezier edge connections, and a properties panel

**Prerequisites**: Management UI (Phase 1-4 of `management-ui.md`) must be implemented. This spec replaces Phase 5 (the linear workflow builder) with the canvas editor.

### Design Files

High-fidelity mockup in dispatch's terminal-amber theme:

- [management-ui.pen](designs/management-ui.pen) — "Workflow Canvas Editor" frame
- Key elements: dot-grid canvas, color-coded nodes (green=agent, amber=approval, neutral=trigger), bezier edge curves, connection ports, floating toolbar, right-side properties panel

---

## Phase 1: Data Model — Node Positions & New Step Types

### 1.1 — Extend the step schema with position data

The existing `steps` JSONB column in `workflow_definitions` stores an array of step objects. Each step gains `position` for canvas rendering:

```typescript
// Added to BaseStep in src/execution/workflow-types.ts
interface BaseStep {
  id: string;
  name: string;
  dependsOn: string[];
  position?: { x: number; y: number };  // NEW — canvas coordinates
}
```

No DB migration needed — `steps` is already untyped JSONB. The position data flows through the existing CRUD API. Workflows created before this change have no `position` field and fall back to auto-layout in the UI.

### 1.2 — New step types

```typescript
type WorkflowStep =
  | AgentWorkflowStep       // existing
  | ApprovalWorkflowStep    // existing
  | ConditionalStep         // NEW
  | ParallelGroupStep       // NEW
  | MessageStep;            // NEW

interface ConditionalStep extends BaseStep {
  type: 'conditional';
  config: {
    /** Structured predicate evaluated against prior step outputs */
    condition: ConditionExpression;
    /** Step IDs to run if condition is true */
    thenSteps: string[];
    /** Step IDs to run if condition is false */
    elseSteps: string[];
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
    fromAgentId: string;
    toAgentId: string;
    messageTemplate: string;
  };
}
```

### 1.3 — Condition expression format

Conditions are **structured predicates**, not arbitrary code. No dynamic code execution is used — the evaluator is a pure function that pattern-matches on the operator field.

```typescript
type ConditionExpression = {
  /** Which step's output to evaluate */
  stepId: string;
  /** Operator */
  operator: 'contains' | 'not_contains' | 'equals' | 'not_equals'
           | 'gt' | 'lt' | 'is_empty' | 'is_not_empty' | 'regex_match';
  /** Value to compare against (ignored for is_empty/is_not_empty) */
  value?: string;
};
```

### 1.4 — Schema validation updates

Extend `createWorkflowSchema` in `src/shared/schemas.ts` to validate the new step types while remaining backward-compatible with existing agent/approval-only workflows.

**Files to modify:**
| File | Change |
|------|--------|
| `src/execution/workflow-types.ts` | Add `position` to BaseStep, add ConditionalStep, ParallelGroupStep, MessageStep |
| `src/shared/schemas.ts` | Extend step validation to accept new types |

---

## Phase 2: Parallel & Conditional Execution Engine

### 2.1 — Parallel step runner

When the engine encounters a `ParallelGroupStep`, it runs all `branchSteps` concurrently using `Promise.allSettled`.

```
Execution flow:
  [Trigger] -> [Agent A] -> [Parallel: B, C] -> [Agent D]

Current engine:  A -> B -> C -> D  (sequential)
New engine:      A -> [B | C] -> D  (B and C run concurrently)
```

Create `src/execution/parallel-runner.ts`:

```typescript
export async function* executeParallelBranches(
  branchSteps: AgentWorkflowStep[],
  workflowInput: Record<string, unknown>,
  stepOutputs: Record<string, string>,
  tenantId: string,
  userId: string,
  executionId: string,
  joinStrategy: 'all' | 'any',
  overrides?: ExecutionOverrides,
): AsyncGenerator<WorkflowEvent>
```

- Launches each branch as an independent `executeAgentStream` call
- Events from concurrent branches are interleaved, each tagged with their `stepId`
- `joinStrategy: 'all'` — waits for every branch; combines all outputs
- `joinStrategy: 'any'` — resolves when the first branch completes; cancels remaining via `AbortController`
- All outputs collected into `stepOutputs` for downstream steps

### 2.2 — Condition evaluator

Create `src/execution/condition-evaluator.ts`:

```typescript
export function evaluateCondition(
  condition: ConditionExpression,
  stepOutputs: Record<string, string>,
): boolean
```

Pure function. Uses a switch statement on `condition.operator` to compare `stepOutputs[condition.stepId]` against `condition.value`. No dynamic code execution — just string comparison, numeric comparison, regex testing via `new RegExp()`, and emptiness checks.

### 2.3 — Extend workflow runner

Modify `runStepsFrom` in `src/execution/workflow-runner.ts` to handle new step types:

```typescript
// Inside the step execution loop:
switch (step.type) {
  case 'agent':       // existing — unchanged
  case 'approval':    // existing — unchanged
  case 'parallel':    // NEW — delegate to parallel-runner
  case 'conditional': // NEW — evaluate condition, select branch
  case 'message':     // NEW — synthetic agent-to-agent conversation
}
```

**Conditional** — evaluates `condition`, then recursively runs either `thenSteps` or `elseSteps`. Skipped branch steps are marked `skipped` in `stepStates`.

**Message** — runs `fromAgentId` to generate a message, then passes it as input to `toAgentId`. Both outputs stored.

### 2.4 — New workflow events

Add to `src/execution/workflow-events.ts`:

```typescript
| { type: 'parallel_started'; stepId: string; branchCount: number }
| { type: 'parallel_branch_completed'; stepId: string; branchStepId: string }
| { type: 'parallel_completed'; stepId: string }
| { type: 'condition_evaluated'; stepId: string; result: boolean }
| { type: 'branch_selected'; stepId: string; branch: 'then' | 'else'; stepIds: string[] }
| { type: 'message_sent'; stepId: string; fromAgent: string; toAgent: string }
| { type: 'message_received'; stepId: string; response: string }
```

### Files to create/modify

| File | Change |
|------|--------|
| `src/execution/parallel-runner.ts` | **NEW**: Concurrent branch execution with join strategies |
| `src/execution/condition-evaluator.ts` | **NEW**: Safe structured predicate evaluator |
| `src/execution/workflow-runner.ts` | Add `case 'parallel'`, `case 'conditional'`, `case 'message'` handlers |
| `src/execution/workflow-events.ts` | Add new event types |
| `src/shared/schemas.ts` | Add validation for new step configs |

---

## Phase 3: Canvas Editor UI

Replace the linear step builder (`workflow-form-page.tsx`, `workflow-step-builder.tsx`, `workflow-step-card.tsx`) with a visual canvas editor.

### 3.1 — Canvas architecture

```
+------------------------------------------------------------------+
| toolbar: workflow name, status badge, zoom controls, save        |
+------------------+----------------------------+------------------+
|                  |                            |                  |
|  (sidebar nav)   |      NODE CANVAS           | PROPERTIES PANEL |
|                  |                            |                  |
|  Agents          |  [Trigger] -> [Agent] ->   |  Selected node's |
|  Tools           |               [Agent] ->   |  configuration   |
|  Skills          |               [Approval]   |  (agent select,  |
|  Workflows <-    |                            |   task, deps)    |
|                  |  +---------------------+   |                  |
|                  |  | + Agent  + Approval  |   |                  |
|                  |  | + Parallel + Cond.   |   |                  |
|                  |  +---------------------+   |                  |
+------------------+----------------------------+------------------+
```

### 3.2 — Canvas components

| File | Lines | Purpose |
|------|-------|---------|
| `ui/src/components/workflows/canvas/workflow-canvas.tsx` | ~120 | Main canvas: pan/zoom via CSS transforms, renders nodes + edges, handles selection |
| `ui/src/components/workflows/canvas/canvas-node.tsx` | ~80 | Single draggable node: color-coded header, body preview, input/output connection ports |
| `ui/src/components/workflows/canvas/canvas-edge.tsx` | ~40 | SVG bezier curve between two node ports |
| `ui/src/components/workflows/canvas/canvas-toolbar.tsx` | ~50 | Floating bottom bar: add-node buttons (color-coded by type) |
| `ui/src/components/workflows/canvas/node-properties-panel.tsx` | ~100 | Right panel: shows selected node's config form fields |
| `ui/src/components/workflows/canvas/use-canvas-state.ts` | ~80 | Hook: node positions, selection, dragging, zoom/pan state via useReducer |
| `ui/src/components/workflows/workflow-form-page.tsx` | ~80 | **REWRITE**: Canvas layout with toolbar, canvas area, properties panel |

### 3.3 — Canvas interactions

**Pan & zoom**: Mouse wheel to zoom, click-drag on empty canvas to pan. Canvas state tracks `offset: {x, y}` and `scale: number`, applied as CSS `transform`.

**Node dragging**: Click-drag a node to reposition. Updates `position` in the step data. On save, positions persist to the DB via the existing workflow PUT API.

**Edge creation**: Drag from an output port to an input port to create a `dependsOn` relationship. Visual feedback with a temporary edge while dragging.

**Node selection**: Click a node to select it. Selected node gets a glow effect (matching the mockup: `box-shadow` with the node's accent color). Properties panel populates with the selected node's config. Click empty canvas to deselect.

**Add nodes**: Floating toolbar at the bottom with color-coded buttons per node type. Clicking adds a new node at the center of the current viewport with a default name.

**Delete nodes**: Select a node, press Delete/Backspace, or click the X in the properties panel. Removes the node and any edges referencing it.

### 3.4 — Node visual design

Each node type has a distinct color scheme (matching the Pencil mockup):

| Node Type | Border | Header BG | Icon | Accent Color |
|-----------|--------|-----------|------|-------------|
| Trigger | `#3d3528` | `#332b1e` | `play` | `#f0c040` |
| Agent | `#4a7a4a` | `#1a2e1a` | `bot` | `#6aaa6a` |
| Approval | `#a07030` | `#2e2210` | `shield-check` | `#d4a040` |
| Conditional | `#4a4a7a` | `#1a1a2e` | `git-branch` | `#6a6aaa` |
| Parallel | `#7a4a7a` | `#2e1a2e` | `columns` | `#aa6aaa` |
| Message | `#4a7a7a` | `#1a2e2e` | `message-square` | `#6aaaaa` |

Node structure:
```
+----------------------------+
| [icon] Node Name    [TYPE] |  <- colored header
+----------------------------+
| agent-name                 |  <- body preview (muted text)
| Task description...        |
+----------------------------+
  o                        o    <- input/output ports (colored dots)
```

Rounded corners (8px). Selected node gets a subtle glow shadow in its accent color.

### 3.5 — Auto-layout for legacy workflows

Workflows created before the canvas (no `position` data) get auto-positioned using a left-to-right topological layout:

```typescript
function autoLayoutSteps(steps: WorkflowStep[]): WorkflowStep[] {
  const ordered = topologicalSort(steps);
  return ordered.map((step, i) => ({
    ...step,
    position: step.position ?? { x: 80 + i * 280, y: 200 },
  }));
}
```

---

## Phase 4: Chat View — Workflow Progress for New Events

Update the chat-side workflow progress component to render the new event types.

| File | Change |
|------|--------|
| `ui/src/types.ts` | Add new `WorkflowEvent` variants for parallel, conditional, message |
| `ui/src/chat-reducer.ts` | Add reducer cases for new events |
| `ui/src/components/WorkflowProgress.tsx` | Render parallel branches (indented), condition results, message exchanges |

---

## Implementation Order

```
Phase 1: Data model (position field, new step type definitions)
Phase 2: Backend engine (parallel runner, condition evaluator, new step handlers)
Phase 3: Canvas editor UI (replace linear builder)
Phase 4: Chat progress UI (render new event types)
```

Phase 1 is a non-breaking additive change. Phase 2 is backward-compatible — existing agent/approval workflows run unchanged. Phases 3-4 are pure frontend.

---

## Verification

### Phase 1
- Existing workflow CRUD still works
- Steps can include `position` field; it persists and round-trips through the API
- New step types validate correctly in the create/update schemas

### Phase 2
- **Backward compat**: Existing `trip-advisor-workflow` (agent -> agent -> approval) runs unchanged
- **Parallel**: Create a workflow with a parallel step containing two agent branches. Verify both run concurrently (check timestamps or interleaved events) and their outputs merge for the next step
- **Conditional**: Create a workflow where a condition step checks agent output and routes to the correct branch. Verify the skipped branch is not executed
- **Message**: Create a workflow where agent A produces output, a message step sends it to agent B for review, and B's response feeds the next step

### Phase 3
- Open the canvas editor for an existing workflow — nodes render at correct positions (or auto-layout for legacy)
- Drag a node — position updates and persists on save
- Add a new agent node via the toolbar — appears on canvas
- Connect two nodes by dragging between ports — `dependsOn` updates
- Select a node — properties panel shows its config; edit and save
- Create a parallel node with two agent branches — visually distinct

### Phase 4
- Execute a parallel workflow via chat — progress shows branches running concurrently
- Execute a conditional workflow — progress shows which branch was selected
- Execute a message workflow — progress shows the agent-to-agent exchange

### Key Existing Files Referenced

- Workflow engine: `src/execution/workflow-runner.ts`, `workflow-types.ts`, `workflow-events.ts`
- Agent execution: `src/execution/executor.ts`
- DB schema: `src/db/schema.ts` (workflow_definitions, workflow_executions)
- API routes: `src/api/routes/workflows.ts`
- Schemas: `src/shared/schemas.ts`
- UI workflow builder: `ui/src/components/workflows/` (to be replaced in Phase 3)
- UI chat progress: `ui/src/components/WorkflowProgress.tsx`
- UI state: `ui/src/chat-reducer.ts`, `ui/src/types.ts`
- Design mockup: `specs/future/designs/management-ui.pen` (Workflow Canvas Editor frame)
