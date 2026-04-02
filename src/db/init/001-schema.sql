-- Agent Platform — Initial Schema
-- Auto-run by PostgreSQL Docker on first start (empty data volume).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Skill Definitions

CREATE TABLE IF NOT EXISTS skill_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  instructions TEXT NOT NULL,
  resources JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_skills_tenant_name_version
  ON skill_definitions (tenant_id, name, version);
CREATE INDEX IF NOT EXISTS idx_skills_tenant_status
  ON skill_definitions (tenant_id, status);

-- Agent Definitions

CREATE TABLE IF NOT EXISTS agent_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  capabilities TEXT[] NOT NULL DEFAULT '{}',
  system_prompt TEXT NOT NULL,
  provider_id TEXT NOT NULL DEFAULT 'anthropic',
  model TEXT NOT NULL DEFAULT 'claude-sonnet-4-20250514',
  input_schema JSONB,
  output_schema JSONB,
  required_permissions TEXT[] NOT NULL DEFAULT '{}',
  max_iterations INTEGER NOT NULL DEFAULT 10,
  max_token_budget INTEGER NOT NULL DEFAULT 100000,
  timeout_ms INTEGER NOT NULL DEFAULT 300000,
  data_classification TEXT NOT NULL DEFAULT 'internal',
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agents_tenant_name_version
  ON agent_definitions (tenant_id, name, version);
CREATE INDEX IF NOT EXISTS idx_agents_tenant_status
  ON agent_definitions (tenant_id, status);

-- Workflow Definitions

CREATE TABLE IF NOT EXISTS workflow_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  steps JSONB NOT NULL,
  trigger JSONB NOT NULL DEFAULT '{"type":"manual"}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflows_tenant_name_version
  ON workflow_definitions (tenant_id, name, version);
CREATE INDEX IF NOT EXISTS idx_workflows_tenant_status
  ON workflow_definitions (tenant_id, status);

-- Tool Definitions
-- Two execution types:
--   'builtin' — maps to a code-level handler via config.builtin_id
--   'http'    — platform makes HTTP request per config (url, method, headers, etc.)

CREATE TABLE IF NOT EXISTS tool_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  input_schema JSONB NOT NULL,
  type TEXT NOT NULL DEFAULT 'http',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  required_permissions TEXT[] NOT NULL DEFAULT '{}',
  timeout_ms INTEGER NOT NULL DEFAULT 30000,
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tools_tenant_name_version
  ON tool_definitions (tenant_id, name, version);
CREATE INDEX IF NOT EXISTS idx_tools_tenant_status
  ON tool_definitions (tenant_id, status);

-- Agent <-> Tool Join Table

CREATE TABLE IF NOT EXISTS agent_tool_refs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_definition_id UUID NOT NULL REFERENCES agent_definitions(id) ON DELETE CASCADE,
  tool_definition_id UUID NOT NULL REFERENCES tool_definitions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_tool
  ON agent_tool_refs (agent_definition_id, tool_definition_id);
CREATE INDEX IF NOT EXISTS idx_agent_tools_agent
  ON agent_tool_refs (agent_definition_id);

-- Agent <-> Skill Join Table

CREATE TABLE IF NOT EXISTS agent_skill_refs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_definition_id UUID NOT NULL REFERENCES agent_definitions(id) ON DELETE CASCADE,
  skill_definition_id UUID NOT NULL REFERENCES skill_definitions(id),
  priority INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_skill
  ON agent_skill_refs (agent_definition_id, skill_definition_id);
CREATE INDEX IF NOT EXISTS idx_agent_skills_agent
  ON agent_skill_refs (agent_definition_id);

-- Agent Executions

CREATE TABLE IF NOT EXISTS agent_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_definition_id UUID NOT NULL REFERENCES agent_definitions(id),
  tenant_id UUID NOT NULL,
  user_id UUID NOT NULL,
  parent_execution_id UUID,
  status TEXT NOT NULL DEFAULT 'pending',
  input JSONB NOT NULL,
  output JSONB,
  messages JSONB,
  current_iteration INTEGER NOT NULL DEFAULT 0,
  total_input_tokens INTEGER NOT NULL DEFAULT 0,
  total_output_tokens INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_executions_tenant
  ON agent_executions (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_executions_parent
  ON agent_executions (parent_execution_id);
CREATE INDEX IF NOT EXISTS idx_executions_agent
  ON agent_executions (agent_definition_id);

-- Execution Events (Audit Trail)

CREATE TABLE IF NOT EXISTS execution_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id UUID NOT NULL REFERENCES agent_executions(id),
  event_index INTEGER NOT NULL,
  parent_execution_id UUID,
  tenant_id UUID NOT NULL,
  user_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_execution
  ON execution_events (execution_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_events_execution_index
  ON execution_events (execution_id, event_index);

-- Workflow Executions

CREATE TABLE IF NOT EXISTS workflow_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_definition_id UUID NOT NULL REFERENCES workflow_definitions(id),
  tenant_id UUID NOT NULL,
  user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  step_states JSONB NOT NULL DEFAULT '{}'::jsonb,
  step_outputs JSONB NOT NULL DEFAULT '{}'::jsonb,
  input JSONB NOT NULL,
  output JSONB,
  error TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_executions_tenant
  ON workflow_executions (tenant_id, status);
