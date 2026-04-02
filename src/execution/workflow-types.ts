/**
 * TypeScript types for workflow step configuration.
 *
 * Matches the shape stored in the `steps` JSONB column
 * of workflow_definitions.
 */

export type WorkflowStep =
  | AgentWorkflowStep
  | ApprovalWorkflowStep;

interface BaseStep {
  id: string;
  name: string;
  dependsOn: string[];
}

export interface AgentWorkflowStep extends BaseStep {
  type: 'agent';
  config: AgentStepConfig;
}

export interface ApprovalWorkflowStep extends BaseStep {
  type: 'approval';
  config: ApprovalStepConfig;
}

export interface AgentStepConfig {
  agentDefinitionId: string;
  taskDescription: string;
}

export interface ApprovalStepConfig {
  prompt: string;
}
