import { z } from 'zod';

// --- Shared ---

export const statusChangeSchema = z.object({
  status: z.enum(['draft', 'active', 'deprecated']),
});

// --- Agent Schemas ---

export const createAgentSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  systemPrompt: z.string().min(1),
  providerId: z.string().default('anthropic'),
  model: z.string().optional(),
  capabilities: z.array(z.string()).default([]),
  requiredPermissions: z.array(z.string()).default([]),
  maxIterations: z.number().int().positive().default(10),
  maxTokenBudget: z.number().int().positive().default(100000),
  timeoutMs: z.number().int().positive().default(300000),
  dataClassification: z.enum(['public', 'internal', 'confidential', 'restricted']).default('internal'),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  outputSchema: z.record(z.string(), z.unknown()).optional(),
  skillIds: z.array(z.string()).optional(),
  toolIds: z.array(z.string()).optional(),
});

export const updateAgentSchema = createAgentSchema.partial();

// --- Skill Schemas ---

export const createSkillSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  instructions: z.string().min(1),
  resources: z.array(z.object({
    name: z.string(),
    content: z.string(),
    contentType: z.string().optional(),
  })).default([]),
  tags: z.array(z.string()).default([]),
});

export const updateSkillSchema = createSkillSchema.partial();

// --- Tool Schemas ---

export const createToolSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  inputSchema: z.record(z.string(), z.unknown()),
  type: z.enum(['builtin', 'http']).default('http'),
  config: z.record(z.string(), z.unknown()).default({}),
  requiredPermissions: z.array(z.string()).default([]),
  timeoutMs: z.number().int().positive().default(30000),
});

export const updateToolSchema = createToolSchema.partial();

// --- Workflow Schemas ---

export const createWorkflowSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  steps: z.array(z.record(z.string(), z.unknown())),
  trigger: z.record(z.string(), z.unknown()).default({ type: 'manual' }),
});

export const updateWorkflowSchema = createWorkflowSchema.partial();
