import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  integer,
  index,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';

// --- Resource Descriptors (Semantic Routing) ---
// LLM-generated retrieval-optimized text + embedding for each agent/workflow/skill.
// Used by the semantic routing pipeline (query expansion → vector search → re-ranking).

export const resourceDescriptors = pgTable('resource_descriptors', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  resourceKind: text('resource_kind').notNull(),  // 'agent' | 'workflow' | 'skill'
  resourceId: uuid('resource_id').notNull(),
  descriptorText: text('descriptor_text').notNull(),
  embedding: vector('embedding', { dimensions: 768 }).notNull(),
  embeddingModel: text('embedding_model').notNull().default('nomic-embed-text'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('uq_descriptors_resource').on(table.resourceKind, table.resourceId),
  index('idx_descriptors_tenant').on(table.tenantId),
]);

// --- Skill Definitions ---

export const skillDefinitions = pgTable('skill_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  instructions: text('instructions').notNull(),
  resources: jsonb('resources').notNull().default([]),
  tags: text('tags').array().notNull().default([]),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_skills_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_skills_tenant_status').on(table.tenantId, table.status),
]);

// --- Agent Definitions ---

export const agentDefinitions = pgTable('agent_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  capabilities: text('capabilities').array().notNull().default([]),
  systemPrompt: text('system_prompt').notNull(),
  providerId: text('provider_id').notNull().default('anthropic'),
  model: text('model').notNull().default('claude-sonnet-4-20250514'),
  inputSchema: jsonb('input_schema'),
  outputSchema: jsonb('output_schema'),
  requiredPermissions: text('required_permissions').array().notNull().default([]),
  maxIterations: integer('max_iterations').notNull().default(10),
  maxTokenBudget: integer('max_token_budget').notNull().default(100000),
  timeoutMs: integer('timeout_ms').notNull().default(300000),
  dataClassification: text('data_classification').notNull().default('internal'),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_agents_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_agents_tenant_status').on(table.tenantId, table.status),
]);

// --- Workflow Definitions ---

export const workflowDefinitions = pgTable('workflow_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  steps: jsonb('steps').notNull(),
  trigger: jsonb('trigger').notNull().default({ type: 'manual' }),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_workflows_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_workflows_tenant_status').on(table.tenantId, table.status),
]);

// --- Tool Definitions ---
// Tools are shared, versioned, tenant-scoped. Two execution types:
//   'builtin' — maps to a code-level handler via config.builtinId
//   'http'    — the platform makes an HTTP request per config (url, method, headers, etc.)

export const toolDefinitions = pgTable('tool_definitions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  inputSchema: jsonb('input_schema').notNull(),
  type: text('type').notNull().default('http'),
  config: jsonb('config').notNull().default({}),
  requiredPermissions: text('required_permissions').array().notNull().default([]),
  timeoutMs: integer('timeout_ms').notNull().default(30000),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').notNull(),
}, (table) => [
  uniqueIndex('uq_tools_tenant_name_version').on(table.tenantId, table.name, table.version),
  index('idx_tools_tenant_status').on(table.tenantId, table.status),
]);

// --- Agent ↔ Tool Join Table ---

export const agentToolRefs = pgTable('agent_tool_refs', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentDefinitionId: uuid('agent_definition_id').notNull().references(() => agentDefinitions.id, { onDelete: 'cascade' }),
  toolDefinitionId: uuid('tool_definition_id').notNull().references(() => toolDefinitions.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('uq_agent_tool').on(table.agentDefinitionId, table.toolDefinitionId),
  index('idx_agent_tools_agent').on(table.agentDefinitionId),
]);

// --- Agent ↔ Skill Join Table ---

export const agentSkillRefs = pgTable('agent_skill_refs', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentDefinitionId: uuid('agent_definition_id').notNull().references(() => agentDefinitions.id, { onDelete: 'cascade' }),
  skillDefinitionId: uuid('skill_definition_id').notNull().references(() => skillDefinitions.id),
  priority: integer('priority').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('uq_agent_skill').on(table.agentDefinitionId, table.skillDefinitionId),
  index('idx_agent_skills_agent').on(table.agentDefinitionId),
]);

// --- Agent Executions ---

export const agentExecutions = pgTable('agent_executions', {
  id: uuid('id').primaryKey().defaultRandom(),
  agentDefinitionId: uuid('agent_definition_id').notNull().references(() => agentDefinitions.id),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  parentExecutionId: uuid('parent_execution_id'),
  status: text('status').notNull().default('pending'),
  input: jsonb('input').notNull(),
  output: jsonb('output'),
  messages: jsonb('messages'),
  currentIteration: integer('current_iteration').notNull().default(0),
  totalInputTokens: integer('total_input_tokens').notNull().default(0),
  totalOutputTokens: integer('total_output_tokens').notNull().default(0),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  metadata: jsonb('metadata').default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_executions_tenant').on(table.tenantId, table.status),
  index('idx_executions_parent').on(table.parentExecutionId),
  index('idx_executions_agent').on(table.agentDefinitionId),
]);

// --- Tool Execution Logs ---
// Audit trail for every tool invocation during agent execution.
// Records arguments, results, timing, and permission decisions.

export const toolExecutionLogs = pgTable('tool_execution_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  executionId: uuid('execution_id').notNull().references(() => agentExecutions.id),
  tenantId: uuid('tenant_id').notNull(),
  toolName: text('tool_name').notNull(),
  toolType: text('tool_type').notNull(),              // 'http' | 'builtin'
  arguments: jsonb('arguments').notNull().default({}),
  result: text('result'),                              // truncated output
  status: text('status').notNull(),                    // 'success' | 'validation_failed' | 'permission_denied' | 'error'
  permissionDecision: text('permission_decision'),     // 'allowed' | 'denied' with reason
  durationMs: integer('duration_ms'),
  iteration: integer('iteration').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_tool_logs_execution').on(table.executionId),
  index('idx_tool_logs_tenant').on(table.tenantId, table.toolName),
]);

// --- Workflow Executions ---

export const workflowExecutions = pgTable('workflow_executions', {
  id: uuid('id').primaryKey().defaultRandom(),
  workflowDefinitionId: uuid('workflow_definition_id').notNull().references(() => workflowDefinitions.id),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  status: text('status').notNull().default('pending'),
  stepStates: jsonb('step_states').notNull().default({}),
  stepOutputs: jsonb('step_outputs').notNull().default({}),
  input: jsonb('input').notNull(),
  output: jsonb('output'),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_workflow_executions_tenant').on(table.tenantId, table.status),
]);

// --- Execution Metrics ---
// Pre-aggregated per-execution metrics for dashboards and cost analysis.
// Written once when an execution completes.

export const executionMetrics = pgTable('execution_metrics', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),

  // What ran
  executionType: text('execution_type').notNull(),           // 'agent' | 'workflow'
  executionId: uuid('execution_id').notNull(),
  definitionId: uuid('definition_id').notNull(),
  definitionName: text('definition_name').notNull(),

  // Cost — token counts as the cost proxy
  totalInputTokens: integer('total_input_tokens').notNull().default(0),
  totalOutputTokens: integer('total_output_tokens').notNull().default(0),
  totalTokens: integer('total_tokens').notNull().default(0),

  // Reliability
  status: text('status').notNull(),
  stopReason: text('stop_reason'),
  errorCategory: text('error_category'),
  errorMessage: text('error_message'),

  // Performance
  durationMs: integer('duration_ms').notNull(),
  iterationCount: integer('iteration_count').notNull(),
  toolCallCount: integer('tool_call_count').notNull(),

  // Metadata
  providerId: text('provider_id').notNull(),
  model: text('model').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_metrics_tenant').on(table.tenantId),
  index('idx_metrics_definition').on(table.executionType, table.definitionId),
  index('idx_metrics_created').on(table.createdAt),
  index('idx_metrics_status').on(table.tenantId, table.status),
]);
