# React UI for Agent Execution Platform

## Overview

A simple React frontend for the agent execution platform. Provides a chat interface that streams agent responses in real-time via SSE, showing tool calls inline as they happen.

## Project Context

The backend is a Hono API server running on `http://localhost:3100` that manages AI agents, tools, and executions. The backend already supports:

- **REST endpoints** for listing/viewing agents (`GET /api/v1/agents`)
- **Synchronous execution** (`POST /api/v1/agents/:id/execute`)
- **SSE streaming execution** (`POST /api/v1/agents/:id/stream`)

The frontend lives in `ui/` at the project root.

## Tech Stack

- **React 19** with TypeScript
- **Vite** for bundling (use `bun create vite ui --template react-ts`)
- **Tailwind CSS v4** for styling
- **No component library** — plain HTML + Tailwind
- **bun** as the package manager (not npm/yarn)

## Authentication

All API requests require two headers:

```
X-Tenant-ID: 00000000-0000-0000-0000-000000000001
X-User-ID: 00000000-0000-0000-0000-000000000002
```

These are hardcoded test values. Add them to every fetch request.

## API Endpoints

### List agents

```
GET /api/v1/agents
→ Array<{
    id: string,
    name: string,
    description: string,
    providerId: string,
    model: string,
    status: string,
    ...
  }>
```

### Get agent detail

```
GET /api/v1/agents/:id
→ { ...agent, skills: [...], tools: [...] }
```

### Execute (sync)

```
POST /api/v1/agents/:id/execute
Body: { "input": "user's message" }
→ {
    executionId: string,
    status: "completed" | "failed",
    output: string | null,
    error: string | null
  }
```

### Execute (streaming SSE)

```
POST /api/v1/agents/:id/stream
Body: { "input": "user's message" }
→ SSE stream with events:

  event: text_delta     data: {"type":"text_delta","text":"token"}
  event: tool_call      data: {"type":"tool_call","id":"...","name":"get_weather","arguments":{...}}
  event: tool_result    data: {"type":"tool_result","id":"...","content":"...weather data..."}
  event: done           data: {"type":"done","executionId":"...","output":"full text"}
  event: error          data: {"type":"error","error":"message"}
```

**Important:** This is a POST-based SSE stream, NOT a GET EventSource. Use `fetch()` with `ReadableStream` and parse the SSE format manually. The response is `text/event-stream` with lines like:

```
event: text_delta
data: {"type":"text_delta","text":"The "}

event: text_delta
data: {"type":"text_delta","text":"weather "}
```

## AgentEvent Type

The discriminated union for SSE events:

```typescript
type AgentEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; arguments: Record<string, unknown> }
  | { type: 'tool_result'; id: string; content: string }
  | { type: 'done'; executionId: string; output: string }
  | { type: 'error'; error: string };
```

## UI Layout

```
┌─────────────────────────────────────────────────┐
│  Agent Playground                    [agent ▾]  │
├─────────────────────────────────────────────────┤
│                                                 │
│  Chat message history area                      │
│                                                 │
│  ┌─ User ──────────────────────────────────┐   │
│  │ What's the weather in Tokyo?             │   │
│  └──────────────────────────────────────────┘   │
│                                                 │
│  ┌─ Assistant ─────────────────────────────┐   │
│  │ Let me check the weather...              │   │
│  │                                          │   │
│  │ ┌─ Tool: get_weather ──────────────┐    │   │
│  │ │ args: { "city": "Tokyo" }         │    │   │
│  │ │ ─────────────────────────────     │    │   │
│  │ │ result: { temp: 15°C, ... }       │    │   │
│  │ └──────────────────────────────────┘    │   │
│  │                                          │   │
│  │ The weather in Tokyo is currently 15°C   │   │
│  │ with partly cloudy skies...              │   │
│  └──────────────────────────────────────────┘   │
│                                                 │
├─────────────────────────────────────────────────┤
│  [Type a message...                    ] [Send] │
└─────────────────────────────────────────────────┘
```

## Components

1. **App** — Top-level layout, holds state for selected agent + conversation
2. **AgentSelector** — Dropdown that fetches `GET /api/v1/agents` and lets user pick one
3. **ChatHistory** — Scrollable list of messages (user + assistant)
4. **ChatMessage** — Single message bubble. User messages are right-aligned, assistant left-aligned
5. **ToolCallCard** — Collapsible card shown inline within an assistant message when a tool was called. Shows tool name, arguments (as formatted JSON), and result (truncated if long, expandable)
6. **ChatInput** — Text input + send button. Disabled while streaming. Enter to send
7. **StreamingIndicator** — Subtle pulsing dot or "thinking..." shown while waiting for first token

## Streaming Implementation

Use `fetch()` to POST to the stream endpoint, then read the response body as a stream:

```typescript
const response = await fetch(`/api/v1/agents/${agentId}/stream`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Tenant-ID': TENANT_ID,
    'X-User-ID': USER_ID,
  },
  body: JSON.stringify({ input }),
});

const reader = response.body!.getReader();
const decoder = new TextDecoder();

// Parse SSE lines from chunks
// Each event has: "event: <type>\ndata: <json>\n\n"
```

Write a small SSE parser that:

- Buffers incoming text
- Splits on `\n\n` to find complete events
- Extracts `event:` and `data:` fields
- Parses the data JSON
- Returns typed `AgentEvent` objects

## State Management

Keep it simple — `useState` + `useReducer` in the App component:

```typescript
type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: Array<{
    id: string;
    name: string;
    arguments: Record<string, unknown>;
    result?: string;
  }>;
  isStreaming?: boolean;
};
```

As SSE events arrive:

- `text_delta` → append to the current assistant message's `content`
- `tool_call` → add to current assistant message's `toolCalls` array
- `tool_result` → find matching tool call by `id`, set its `result`
- `done` → mark message as complete, re-enable input
- `error` → show error toast/banner

## Styling Guidelines

- Dark theme (dark gray background `#1a1a2e`, lighter cards `#16213e`)
- Monospace font for tool call arguments/results
- User messages: right-aligned, blue-ish background
- Assistant messages: left-aligned, darker background
- Tool call cards: bordered, slightly indented, collapsible
- Responsive — works on desktop widths (don't worry about mobile)
- Auto-scroll to bottom as new tokens arrive

## File Structure

```
ui/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── api/
│   │   ├── client.ts          # fetch wrapper with auth headers
│   │   └── sse-parser.ts      # POST-based SSE stream parser
│   ├── components/
│   │   ├── AgentSelector.tsx
│   │   ├── ChatHistory.tsx
│   │   ├── ChatMessage.tsx
│   │   ├── ChatInput.tsx
│   │   ├── ToolCallCard.tsx
│   │   └── StreamingIndicator.tsx
│   ├── types.ts               # AgentEvent, ChatMessage, Agent types
│   └── index.css              # Tailwind imports
```

## Vite Config

Configure the dev server to proxy API requests to avoid CORS issues:

```typescript
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3100',
        changeOrigin: true,
      },
    },
  },
});
```

With the proxy, the frontend can fetch from `/api/v1/agents` (relative) instead of the full URL.

## Scripts

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  }
}
```

## What NOT to Build

- No authentication/login screens — use hardcoded test headers
- No agent creation/editing UI — just list + select existing agents
- No routing (react-router) — single page
- No state management library (Redux, Zustand) — useState/useReducer is fine
- No tests yet — focus on getting it working
- No component library (MUI, shadcn, etc) — plain Tailwind

## Verification

After building, running `cd ui && bun run dev` should start the Vite dev server. With the backend running (`bun run dev` in the project root):

1. See the agent selector populated with "weather-agent"
2. Select it and type "What's the weather in Tokyo?"
3. See the streaming response appear token-by-token
4. See the tool call card appear with the get_weather call and its result
5. See the final assistant message with the weather summary
