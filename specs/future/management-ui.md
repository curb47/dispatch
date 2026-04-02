# Self-Service Management UI

## Context

Dispatch already has a full CRUD API for agents, tools, skills, and workflows — but no management UI. Users can only interact through the chat interface. This spec covers making the platform **fully self-service**: users can create and configure their own agents, wire up HTTP tools, compose multi-agent workflows, and connect external MCP servers — all through a browser-based admin interface.

**Current state**: Backend CRUD APIs all work. UI is chat-only. Tools are HTTP-endpoint or builtin only.

**Target state**: Full management UI for agents, tools, skills, workflows, and MCP server connections.

**Prerequisites**: None — all backend APIs exist. This is pure frontend work (Phases 1-5) plus full-stack for MCP client support (Phase 6).

### Design Files

High-fidelity mockups matching dispatch's terminal-amber theme:

- [management-ui.pen](designs/management-ui.pen) — Editable Pencil source (design system + all screens)
- [Agent List View](designs/agent-list-view.png) — Admin shell with sidebar, filters, search, and agent rows
- [Agent Edit Form](designs/agent-edit-form.png) — Collapsible sections for identity, prompt, model, limits, tools, skills
- [Workflow Step Builder](designs/workflow-step-builder.png) — Numbered step cards with dependency chips and add-step buttons

---

## Phase 1: Management UI Foundation

### Navigation & Routing

Add hash-based routing to switch between Chat and Admin views. No new dependencies.

```
Route patterns:
  #/              -> Chat (existing)
  #/admin/agents  -> Agent list
  #/admin/agents/new    -> Agent create
  #/admin/agents/:id    -> Agent edit
  #/admin/tools         -> Tool list (same pattern)
  #/admin/skills        -> Skill list (same pattern)
  #/admin/workflows     -> Workflow list (same pattern)
  #/admin/mcp-servers   -> MCP server list (same pattern)
```

### Wireframe: App Shell with Admin Toggle

```
+-----------------------------------------------------------+
|  DISPATCH          [Chat] [Admin]              Settings    |
+-----------+-----------------------------------------------+
|           |                                               |
| AGENTS <- |  Content area (list or form)                  |
| TOOLS     |                                               |
| SKILLS    |                                               |
| WORKFLOWS |                                               |
| MCP       |                                               |
|           |                                               |
|           |                                               |
+-----------+-----------------------------------------------+

Sidebar: 200px fixed, same bg-elevated as cards.
Toggle: Two buttons in header, accent border on active.
In Chat mode, sidebar is hidden, full-width chat (unchanged).
```

### Files to Create

| File | Purpose |
|------|---------|
| `ui/src/hooks/use-hash-route.ts` | Hash routing hook, parses `Route` type |
| `ui/src/api/admin-client.ts` | All CRUD fetch functions (agents, tools, skills, workflows, mcp-servers) |
| `ui/src/admin-types.ts` | TypeScript types for admin resources |
| `ui/src/components/admin/admin-layout.tsx` | Sidebar + content shell |
| `ui/src/components/admin/admin-sidebar.tsx` | Nav links |
| `ui/src/components/admin/shared/resource-list.tsx` | Generic table component |
| `ui/src/components/admin/shared/status-badge.tsx` | draft/active/deprecated pill |
| `ui/src/components/admin/shared/form-field.tsx` | Label + input + error wrapper |
| `ui/src/components/admin/shared/form-section.tsx` | Collapsible section |
| `ui/src/components/admin/shared/tag-input.tsx` | Array-of-strings chip input |
| `ui/src/components/admin/shared/json-editor.tsx` | Textarea with JSON validation |
| `ui/src/components/admin/shared/confirm-dialog.tsx` | Confirmation modal |
| `ui/src/hooks/use-resource-list.ts` | Generic list fetch + filter hook |
| `ui/src/hooks/use-resource-form.ts` | Generic create/update form hook |

### Files to Modify

| File | Change |
|------|--------|
| `ui/src/App.tsx` | Add route-based view switching, header toggle |
| `ui/src/api/client.ts` | Export `authHeaders` for reuse |
| `ui/src/index.css` | Add sidebar-slide animation, admin grid layout |

---

## Phase 2: Agent CRUD UI

### Wireframe: Agent List

```
+------------------------------------------------------+
|  AGENTS                              [+ New Agent]   |
+------------------------------------------------------+
|  [All] [Draft] [Active] [Deprecated]    Search...    |
+------------------------------------------------------+
|                                                      |
|  weather-agent              ACTIVE    anthropic/...   |
|  Checks weather via wttr.in                    [Edit]|
|  - - - - - - - - - - - - - - - - - - - - - - - - -  |
|  math-agent                 ACTIVE    openai/gpt-4o  |
|  Pure reasoning for math                       [Edit]|
|  - - - - - - - - - - - - - - - - - - - - - - - - -  |
|  code-reviewer-agent        DRAFT     anthropic/...   |
|  Reviews code for quality                      [Edit]|
|                                                      |
+------------------------------------------------------+
```

### Wireframe: Agent Create/Edit Form

```
+------------------------------------------------------+
|  <- Back to Agents          [Save] [Cancel]          |
+------------------------------------------------------+
|                                                      |
|  v IDENTITY                                          |
|  Name ________________________________________       |
|  Description __________________________________      |
|                                                      |
|  v SYSTEM PROMPT                                     |
|  +----------------------------------------------+   |
|  | You are a helpful weather assistant...       |   |
|  |                                              |   |
|  +----------------------------------------------+   |
|                                                      |
|  v MODEL                                             |
|  Provider [Anthropic v]   Model [claude-sonnet v]    |
|                                                      |
|  v EXECUTION LIMITS                                  |
|  Max Iterations [10]  Token Budget [100000]          |
|  Timeout (ms) [300000]  Classification [internal v]  |
|                                                      |
|  > CAPABILITIES  (collapsed)                         |
|  > SCHEMAS  (collapsed)                              |
|                                                      |
|  v TOOLS                                             |
|  [x] wttr-weather    [x] dictionary-api              |
|  [ ] joke-api        [ ] calculator                  |
|                                                      |
|  v SKILLS                                            |
|  [x] travel-knowledge                                |
|  [ ] coding-standards                                |
|                                                      |
+------------------------------------------------------+
```

### Files

| File | Purpose |
|------|---------|
| `ui/src/components/admin/agents/agent-list-view.tsx` | List + filter + search |
| `ui/src/components/admin/agents/agent-form-view.tsx` | Orchestrates form sections |
| `ui/src/components/admin/agents/agent-form-fields.tsx` | Name, desc, prompt, model |
| `ui/src/components/admin/agents/agent-form-config.tsx` | Limits, classification |
| `ui/src/components/admin/agents/agent-tool-picker.tsx` | Multi-select tools |
| `ui/src/components/admin/agents/agent-skill-picker.tsx` | Multi-select skills |

---

## Phase 3: Tool CRUD UI

### Wireframe: Tool Create/Edit

```
+------------------------------------------------------+
|  <- Back to Tools           [Save] [Cancel]          |
+------------------------------------------------------+
|                                                      |
|  v IDENTITY                                          |
|  Name ________________________________________       |
|  Description __________________________________      |
|                                                      |
|  v TYPE                                              |
|  (*) HTTP Tool   ( ) Builtin                         |
|                                                      |
|  v HTTP CONFIGURATION                                |
|  URL Template  [https://wttr.in/{{location}}?f=j1]   |
|  Method  [GET v]                                     |
|                                                      |
|  Headers:                                            |
|  +----------------+------------------+               |
|  | Content-Type   | application/json |  [x]          |
|  +----------------+------------------+               |
|  | ______________ | ________________ |  [x]          |
|  +----------------+------------------+               |
|  [+ Add Header]                                      |
|                                                      |
|  v INPUT SCHEMA (JSON Schema)                        |
|  +----------------------------------------------+   |
|  | {                                            |   |
|  |   "type": "object",                          |   |
|  |   "properties": {                            |   |
|  |     "location": { "type": "string" }         |   |
|  |   },                                         |   |
|  |   "required": ["location"]                   |   |
|  | }                                            |   |
|  +----------------------------------------------+   |
|  Valid JSON                                          |
|                                                      |
+------------------------------------------------------+
```

### Files

| File | Purpose |
|------|---------|
| `ui/src/components/admin/tools/tool-list-view.tsx` | List page |
| `ui/src/components/admin/tools/tool-form-view.tsx` | Orchestrator |
| `ui/src/components/admin/tools/tool-form-fields.tsx` | Name, desc, type |
| `ui/src/components/admin/tools/tool-http-config.tsx` | URL, method, headers editor |
| `ui/src/components/admin/tools/tool-schema-editor.tsx` | JSON Schema textarea |

---

## Phase 4: Skill CRUD UI

### Wireframe: Skill Create/Edit

```
+------------------------------------------------------+
|  <- Back to Skills          [Save] [Cancel]          |
+------------------------------------------------------+
|                                                      |
|  v IDENTITY                                          |
|  Name ________________________________________       |
|  Description __________________________________      |
|  Tags  [travel] [planning] [x]  ___________          |
|                                                      |
|  v INSTRUCTIONS                                      |
|  +----------------------------------------------+   |
|  | When helping with travel, always consider... |   |
|  |                                              |   |
|  +----------------------------------------------+   |
|                                                      |
|  v RESOURCES                                         |
|  +----------------------------------------------+   |
|  | Name: airline-codes                     [x]  |   |
|  | +--------------------------------------+     |   |
|  | | AA=American, UA=United, DL=Delta...  |     |   |
|  | +--------------------------------------+     |   |
|  +----------------------------------------------+   |
|  [+ Add Resource]                                    |
|                                                      |
+------------------------------------------------------+
```

### Files

| File | Purpose |
|------|---------|
| `ui/src/components/admin/skills/skill-list-view.tsx` | List page |
| `ui/src/components/admin/skills/skill-form-view.tsx` | Orchestrator |
| `ui/src/components/admin/skills/skill-form-fields.tsx` | Name, desc, instructions |
| `ui/src/components/admin/skills/skill-resource-editor.tsx` | Add/remove resources |

---

## Phase 5: Workflow Builder UI (Current Model)

Build a form-based workflow editor for the current step types (agent + approval).

### Wireframe: Workflow Step Builder

```
+------------------------------------------------------+
|  <- Back to Workflows       [Save] [Cancel]          |
+------------------------------------------------------+
|                                                      |
|  v IDENTITY                                          |
|  Name ________________________________________       |
|  Description __________________________________      |
|  Trigger: Manual                                     |
|                                                      |
|  v STEPS                                             |
|                                                      |
|  +-- STEP 1 ---------------------------------- [x]+  |
|  | Name: [Check Weather        ]                  |  |
|  | Type: (*) Agent  ( ) Approval                  |  |
|  | Agent: [weather-agent v]                       |  |
|  | Task:                                          |  |
|  | +----------------------------------------+     |  |
|  | | Check the weather for {{input.city}}   |     |  |
|  | +----------------------------------------+     |  |
|  | Depends on: (none -- first step)               |  |
|  +------------------------------------------------+  |
|       |                                              |
|       v                                              |
|  +-- STEP 2 ---------------------------------- [x]+  |
|  | Name: [Suggest Activities   ]                  |  |
|  | Type: (*) Agent  ( ) Approval                  |  |
|  | Agent: [advisor-agent v]                       |  |
|  | Task: [Suggest activities based on weather]    |  |
|  | Depends on: [x] Check Weather                  |  |
|  +------------------------------------------------+  |
|       |                                              |
|       v                                              |
|  +-- STEP 3 ---------------------------------- [x]+  |
|  | Name: [User Approval        ]                  |  |
|  | Type: ( ) Agent  (*) Approval                  |  |
|  | Prompt: [Review the suggestions above]         |  |
|  | Depends on: [x] Suggest Activities             |  |
|  +------------------------------------------------+  |
|                                                      |
|  [+ Add Agent Step]  [+ Add Approval Step]           |
|                                                      |
+------------------------------------------------------+
```

### Files

| File | Purpose |
|------|---------|
| `ui/src/components/admin/workflows/workflow-list-view.tsx` | List page |
| `ui/src/components/admin/workflows/workflow-form-view.tsx` | Orchestrator |
| `ui/src/components/admin/workflows/workflow-form-fields.tsx` | Name, desc, trigger |
| `ui/src/components/admin/workflows/workflow-step-builder.tsx` | Step list + add/remove |
| `ui/src/components/admin/workflows/workflow-step-card.tsx` | Individual step config |
| `ui/src/components/admin/workflows/workflow-step-deps.tsx` | Dependency multi-select |

---

## Phase 6: MCP Client Support (Consume External MCP Servers)

Allow agents to use tools from external MCP servers. Users configure an MCP server connection, dispatch discovers its tools, and agents can call them at runtime.

### How It Works

1. User adds an "MCP Server" resource in the admin UI (URL/command + transport type)
2. Dispatch connects to the MCP server, calls `tools/list` to discover available tools
3. Discovered tools are shown in the agent form's tool picker alongside HTTP/builtin tools
4. At execution time, tool calls for MCP-sourced tools are proxied through the MCP client

### New DB Table: `mcp_servers`

```typescript
{
  id: UUID
  tenantId: UUID
  name: string              // e.g. "GitHub MCP"
  transport: 'stdio' | 'sse'
  config: JSONB             // { url: string } for SSE, { command: string, args: string[] } for stdio
  status: 'draft' | 'active' | 'deprecated'
  discoveredTools: JSONB    // cached tools/list response
  lastDiscoveredAt: Date
  createdAt, updatedAt
}
```

### New Tool Type: `mcp`

```typescript
// Extends existing tool_definitions with type = 'mcp'
interface McpToolConfig {
  mcpServerId: string;      // FK to mcp_servers
  toolName: string;         // name of the tool on that MCP server
}
```

### Wireframe: MCP Server Management

```
+------------------------------------------------------+
|  MCP SERVERS                       [+ Add Server]    |
+------------------------------------------------------+
|                                                      |
|  GitHub MCP                  ACTIVE   SSE             |
|  3 tools discovered                            [Edit]|
|  - - - - - - - - - - - - - - - - - - - - - - - - -  |
|  Filesystem MCP              ACTIVE   stdio           |
|  5 tools discovered                            [Edit]|
|                                                      |
+------------------------------------------------------+

+------------------------------------------------------+
|  <- Back to MCP Servers     [Save] [Cancel]          |
+------------------------------------------------------+
|                                                      |
|  v CONNECTION                                        |
|  Name ________________________________________       |
|  Transport: (*) SSE  ( ) stdio                       |
|                                                      |
|  SSE URL: [http://localhost:3001/mcp]                |
|     -- or for stdio --                               |
|  Command: [npx]  Args: [-y @github/mcp-server]      |
|                                                      |
|  [Test Connection]                                   |
|                                                      |
|  v DISCOVERED TOOLS                                  |
|  [x] create_issue      Create a GitHub issue         |
|  [x] search_repos      Search repositories           |
|  [ ] list_commits      List recent commits           |
|                                                      |
|  Selected tools will be importable into agents.      |
|                                                      |
+------------------------------------------------------+
```

### Files

| File | Purpose |
|------|---------|
| `src/mcp/client.ts` | **NEW**: MCP client — connect, discover tools, call tools |
| `src/mcp/client-pool.ts` | **NEW**: Connection pool for active MCP servers |
| `src/execution/mcp-tool-executor.ts` | **NEW**: Execute tool calls via MCP client |
| `src/execution/tool-loader.ts` | Add `case 'mcp'` to `buildToolFromRow` |
| `src/db/schema.ts` | Add `mcpServers` table |
| `src/api/routes/mcp-servers.ts` | **NEW**: CRUD + test-connection + discover endpoints |
| `src/shared/schemas.ts` | Add `createMcpServerSchema` |
| `ui/src/components/admin/mcp/mcp-server-list-view.tsx` | **NEW**: List page |
| `ui/src/components/admin/mcp/mcp-server-form-view.tsx` | **NEW**: Connection config + tool discovery |
| `ui/src/components/admin/admin-sidebar.tsx` | Add "MCP Servers" nav item |

---

## Implementation Order

```
Phase 1: UI Foundation (routing, shared components, layout)
Phase 2: Agent CRUD UI
Phase 3: Tool CRUD UI (HTTP tools)
Phase 4: Skill CRUD UI
Phase 5: Workflow Builder UI (current model: agent + approval steps)
Phase 6: MCP Client Support (consume external MCP servers as tool sources)
```

Phases 1-5 are pure frontend work against existing APIs. Phase 6 is full-stack (new DB table, backend MCP client, admin UI).

---

## Verification

1. **Phases 1-5**: Open `http://localhost:5173`, toggle to Admin view, verify CRUD operations against the API (create agent, edit tool, build workflow). Verify Chat view still works unchanged.
2. **Phase 6**: Add an external MCP server (e.g., `@modelcontextprotocol/server-filesystem`) in the admin UI. Verify tool discovery populates the list. Assign a discovered MCP tool to an agent. Execute the agent and verify the MCP tool call is proxied correctly.

### Key Existing Files Referenced

- Backend CRUD: `src/api/routes/agents.ts`, `tools.ts`, `skills.ts`, `workflows.ts`
- Schemas: `src/shared/schemas.ts` (Zod validation)
- DB: `src/db/schema.ts` (Drizzle tables)
- Tool loading: `src/execution/tool-loader.ts`
- UI entry: `ui/src/App.tsx`
- UI API client: `ui/src/api/client.ts`
- UI types: `ui/src/types.ts`
- Design tokens: `ui/src/index.css`
- Model catalog: `ui/src/model-catalog.ts` (reuse for provider/model selects)
