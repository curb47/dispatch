import type { ResourceListParams, ResourceStatus, AdminAgent, AdminTool, AdminSkill, AdminWorkflow } from '../admin-types';
import { authHeaders } from './headers';

type ResourceClient<T> = {
  list(params?: ResourceListParams): Promise<T[]>;
  get(id: string): Promise<T>;
  create(data: Partial<T>): Promise<T>;
  update(id: string, data: Partial<T>): Promise<T>;
  updateStatus(id: string, status: ResourceStatus): Promise<T>;
};

function createResourceClient<T>(basePath: string): ResourceClient<T> {
  return {
    async list(params?: ResourceListParams): Promise<T[]> {
      const query = new URLSearchParams();
      if (params?.status) query.set('status', params.status);
      if (params?.q) query.set('q', params.q);
      if (params?.limit) query.set('limit', String(params.limit));
      if (params?.offset) query.set('offset', String(params.offset));
      const qs = query.toString();
      const url = qs ? `${basePath}?${qs}` : basePath;
      const res = await fetch(url, { headers: authHeaders() });
      if (!res.ok) throw new Error(`Failed to list: ${res.status}`);
      return res.json();
    },

    async get(id: string): Promise<T> {
      const res = await fetch(`${basePath}/${id}`, { headers: authHeaders() });
      if (!res.ok) throw new Error(`Failed to get: ${res.status}`);
      return res.json();
    },

    async create(data: Partial<T>): Promise<T> {
      const res = await fetch(basePath, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`Failed to create: ${res.status}`);
      return res.json();
    },

    async update(id: string, data: Partial<T>): Promise<T> {
      const res = await fetch(`${basePath}/${id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error(`Failed to update: ${res.status}`);
      return res.json();
    },

    async updateStatus(id: string, status: ResourceStatus): Promise<T> {
      const res = await fetch(`${basePath}/${id}/status`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error(`Failed to update status: ${res.status}`);
      return res.json();
    },
  };
}

export const agentClient = createResourceClient<AdminAgent>('/api/v1/agents');
export const toolClient = createResourceClient<AdminTool>('/api/v1/tools');
export const skillClient = createResourceClient<AdminSkill>('/api/v1/skills');
export const workflowClient = createResourceClient<AdminWorkflow>('/api/v1/workflows');

// --- Metrics API ---

export type MetricsSummaryRow = {
  definitionId: string;
  definitionName: string;
  executionType: string;
  runCount: number;
  avgTokens: number;
  totalTokens: number;
  avgDurationMs: number;
  successCount: number;
  failureCount: number;
  successRate: number;
};

export type MetricsFailureRow = {
  errorCategory: string | null;
  stopReason: string | null;
  occurrences: number;
  affectedDefinitions: string[];
};

export async function fetchMetricsSummary(days = 30): Promise<{ days: number; summary: MetricsSummaryRow[] }> {
  const res = await fetch(`/api/v1/metrics/summary?days=${days}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch metrics summary: ${res.status}`);
  return res.json();
}

export async function fetchMetricsFailures(days = 7): Promise<{ days: number; failures: MetricsFailureRow[] }> {
  const res = await fetch(`/api/v1/metrics/failures?days=${days}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch metrics failures: ${res.status}`);
  return res.json();
}
