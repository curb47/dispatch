import type { ModelOverride } from '../model-catalog';
import type { Agent, HistoryMessage, StreamEvent, Workflow } from '../types';
import { authHeaders, STREAM_BASE } from './headers';
import { parseSSEStream } from './sse-parser';

export type ClientContext = {
  modelOverride: { providerId: string; model: string } | null;
  themeId: string;
  selectedAgentId: string | null;
  selectedAgentName: string | null;
  lastRoutedAgent: string | null;
};

function overrideFields(modelOverride: ModelOverride, context?: ClientContext): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  if (modelOverride) {
    fields.providerId = modelOverride.providerId;
    fields.model = modelOverride.model;
  }
  if (context) {
    fields.context = context;
  }
  return fields;
}

export async function fetchAgents(): Promise<Agent[]> {
  const response = await fetch('/api/v1/agents', { headers: authHeaders() });
  if (!response.ok) throw new Error(`Failed to fetch agents: ${response.status}`);
  return response.json();
}

export async function fetchAgent(id: string): Promise<Agent> {
  const response = await fetch(`/api/v1/agents/${id}`, { headers: authHeaders() });
  if (!response.ok) throw new Error(`Failed to fetch agent: ${response.status}`);
  return response.json();
}

export async function fetchWorkflows(): Promise<Workflow[]> {
  const response = await fetch('/api/v1/workflows?status=active', { headers: authHeaders() });
  if (!response.ok) throw new Error(`Failed to fetch workflows: ${response.status}`);
  return response.json();
}

async function streamFromResponse(
  response: Response,
  onEvent: (event: StreamEvent) => void,
): Promise<void> {
  if (!response.ok) throw new Error(`Stream request failed: ${response.status}`);
  if (!response.body) throw new Error('Response body is null');

  const reader = response.body.getReader();
  await parseSSEStream(reader, onEvent);
}

export async function streamAgentResponse(
  agentId: string,
  input: string,
  history: HistoryMessage[],
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
  modelOverride?: ModelOverride,
  context?: ClientContext,
): Promise<void> {
  const response = await fetch(`${STREAM_BASE}/api/v1/agents/${agentId}/stream`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ input, history, ...overrideFields(modelOverride ?? null, context) }),
    signal,
  });
  await streamFromResponse(response, onEvent);
}

export async function streamAutoResponse(
  input: string,
  history: HistoryMessage[],
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
  modelOverride?: ModelOverride,
  context?: ClientContext,
): Promise<void> {
  const response = await fetch(`${STREAM_BASE}/api/v1/stream`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ input, history, ...overrideFields(modelOverride ?? null, context) }),
    signal,
  });
  await streamFromResponse(response, onEvent);
}

export async function approveWorkflowStep(
  executionId: string,
  stepId: string,
  response: string,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(
    `${STREAM_BASE}/api/v1/workflows/executions/${executionId}/steps/${stepId}/approve`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ response }),
      signal,
    },
  );
  await streamFromResponse(res, onEvent);
}

export async function streamWorkflowResponse(
  workflowId: string,
  input: Record<string, unknown>,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
  modelOverride?: ModelOverride,
  context?: ClientContext,
): Promise<void> {
  const response = await fetch(`${STREAM_BASE}/api/v1/workflows/${workflowId}/stream`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ input, ...overrideFields(modelOverride ?? null, context) }),
    signal,
  });
  await streamFromResponse(response, onEvent);
}
