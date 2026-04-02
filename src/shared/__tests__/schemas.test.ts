import { describe, expect, it } from 'bun:test';
import {
  createAgentSchema,
  updateAgentSchema,
  statusChangeSchema,
  createSkillSchema,
  updateSkillSchema,
  createToolSchema,
  updateToolSchema,
  createWorkflowSchema,
  updateWorkflowSchema,
} from '../schemas';

describe('statusChangeSchema', () => {
  it('accepts draft', () => {
    const result = statusChangeSchema.safeParse({ status: 'draft' });
    expect(result.success).toBe(true);
  });

  it('accepts active', () => {
    const result = statusChangeSchema.safeParse({ status: 'active' });
    expect(result.success).toBe(true);
  });

  it('accepts deprecated', () => {
    const result = statusChangeSchema.safeParse({ status: 'deprecated' });
    expect(result.success).toBe(true);
  });

  it('rejects invalid status', () => {
    const result = statusChangeSchema.safeParse({ status: 'archived' });
    expect(result.success).toBe(false);
  });

  it('rejects empty object', () => {
    const result = statusChangeSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('createAgentSchema', () => {
  const validAgent = {
    name: 'test-agent',
    description: 'A test agent',
    systemPrompt: 'You are a test agent',
  };

  it('accepts valid minimal input', () => {
    const result = createAgentSchema.safeParse(validAgent);
    expect(result.success).toBe(true);
  });

  it('rejects missing name', () => {
    const { name, ...rest } = validAgent;
    const result = createAgentSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects missing description', () => {
    const { description, ...rest } = validAgent;
    const result = createAgentSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects missing systemPrompt', () => {
    const { systemPrompt, ...rest } = validAgent;
    const result = createAgentSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('provides default providerId', () => {
    const result = createAgentSchema.safeParse(validAgent);
    expect(result.success).toBe(true);
    if (result.success) {
      const data = result.data as Record<string, unknown>;
      expect(data.providerId).toBe('anthropic');
    }
  });

  it('provides default maxIterations', () => {
    const result = createAgentSchema.safeParse(validAgent);
    expect(result.success).toBe(true);
    if (result.success) {
      const data = result.data as Record<string, unknown>;
      expect(data.maxIterations).toBe(10);
    }
  });

  it('provides default dataClassification', () => {
    const result = createAgentSchema.safeParse(validAgent);
    expect(result.success).toBe(true);
    if (result.success) {
      const data = result.data as Record<string, unknown>;
      expect(data.dataClassification).toBe('internal');
    }
  });

  it('accepts optional skillIds', () => {
    const result = createAgentSchema.safeParse({
      ...validAgent,
      skillIds: ['uuid-1', 'uuid-2'],
    });
    expect(result.success).toBe(true);
  });

  it('accepts optional toolIds', () => {
    const result = createAgentSchema.safeParse({
      ...validAgent,
      toolIds: ['uuid-1'],
    });
    expect(result.success).toBe(true);
  });
});

describe('updateAgentSchema', () => {
  it('accepts partial update with just name', () => {
    const result = updateAgentSchema.safeParse({ name: 'new-name' });
    expect(result.success).toBe(true);
  });

  it('accepts empty object', () => {
    const result = updateAgentSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

describe('createSkillSchema', () => {
  const validSkill = {
    name: 'test-skill',
    description: 'A test skill',
    instructions: 'Do the thing step by step',
  };

  it('accepts valid minimal input', () => {
    const result = createSkillSchema.safeParse(validSkill);
    expect(result.success).toBe(true);
  });

  it('rejects missing name', () => {
    const { name, ...rest } = validSkill;
    const result = createSkillSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects missing instructions', () => {
    const { instructions, ...rest } = validSkill;
    const result = createSkillSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('accepts resources array', () => {
    const result = createSkillSchema.safeParse({
      ...validSkill,
      resources: [{ name: 'ref.md', content: '# Reference', contentType: 'text/markdown' }],
    });
    expect(result.success).toBe(true);
  });

  it('accepts tags', () => {
    const result = createSkillSchema.safeParse({
      ...validSkill,
      tags: ['compliance', 'building-codes'],
    });
    expect(result.success).toBe(true);
  });
});

describe('updateSkillSchema', () => {
  it('accepts partial update', () => {
    const result = updateSkillSchema.safeParse({ instructions: 'Updated instructions' });
    expect(result.success).toBe(true);
  });
});

describe('createToolSchema', () => {
  const validTool = {
    name: 'test-tool',
    description: 'A test tool',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  };

  it('accepts valid minimal input', () => {
    const result = createToolSchema.safeParse(validTool);
    expect(result.success).toBe(true);
  });

  it('rejects missing name', () => {
    const { name, ...rest } = validTool;
    const result = createToolSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects missing inputSchema', () => {
    const { inputSchema, ...rest } = validTool;
    const result = createToolSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('defaults type to http', () => {
    const result = createToolSchema.safeParse(validTool);
    expect(result.success).toBe(true);
    if (result.success) {
      const data = result.data as Record<string, unknown>;
      expect(data.type).toBe('http');
    }
  });

  it('accepts builtin type', () => {
    const result = createToolSchema.safeParse({ ...validTool, type: 'builtin' });
    expect(result.success).toBe(true);
  });

  it('rejects invalid type', () => {
    const result = createToolSchema.safeParse({ ...validTool, type: 'grpc' });
    expect(result.success).toBe(false);
  });
});

describe('updateToolSchema', () => {
  it('accepts partial update', () => {
    const result = updateToolSchema.safeParse({ description: 'Updated' });
    expect(result.success).toBe(true);
  });
});

describe('createWorkflowSchema', () => {
  const validWorkflow = {
    name: 'test-workflow',
    description: 'A test workflow',
    steps: [{ id: 'step1', type: 'agent', config: { agentDefinitionId: 'abc' } }],
  };

  it('accepts valid input', () => {
    const result = createWorkflowSchema.safeParse(validWorkflow);
    expect(result.success).toBe(true);
  });

  it('rejects missing name', () => {
    const { name, ...rest } = validWorkflow;
    const result = createWorkflowSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects missing steps', () => {
    const { steps, ...rest } = validWorkflow;
    const result = createWorkflowSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });
});

describe('updateWorkflowSchema', () => {
  it('accepts partial update', () => {
    const result = updateWorkflowSchema.safeParse({ description: 'Updated' });
    expect(result.success).toBe(true);
  });
});
