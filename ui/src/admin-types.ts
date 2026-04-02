export type ResourceStatus = 'draft' | 'active' | 'deprecated';

export type ResourceListParams = {
  status?: ResourceStatus;
  q?: string;
  limit?: number;
  offset?: number;
};

export type AdminAgent = {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  providerId: string;
  model: string;
  status: ResourceStatus;
  capabilities: string[];
  requiredPermissions: string[];
  maxIterations: number;
  maxTokenBudget: number;
  timeoutMs: number;
  dataClassification: string;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
  // Populated on detail endpoint
  tools?: { id: string; name: string; description: string }[];
  skills?: { id: string; name: string; description: string }[];
};

export type AdminTool = {
  id: string;
  name: string;
  description: string;
  type: 'http' | 'builtin';
  inputSchema: Record<string, unknown>;
  config: Record<string, unknown>;
  requiredPermissions: string[];
  timeoutMs: number;
  status: ResourceStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type SkillResource = {
  name: string;
  content: string;
  contentType?: string;
};

export type AdminSkill = {
  id: string;
  name: string;
  description: string;
  instructions: string;
  resources: SkillResource[];
  tags: string[];
  status: ResourceStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowStep = {
  id: string;
  name: string;
  type: 'agent' | 'approval';
  agentId?: string;
  task?: string;
  prompt?: string;
  dependsOn: string[];
};

export type AdminWorkflow = {
  id: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
  trigger: Record<string, unknown>;
  status: ResourceStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};
