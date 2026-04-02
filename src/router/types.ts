// --- Summaries: lightweight views of DB definitions for routing ---

export interface AgentSummary {
  id: string;
  name: string;
  description: string;
  capabilities: string[];
}

export interface WorkflowSummary {
  id: string;
  name: string;
  description: string;
}

export interface SkillSummary {
  id: string;
  name: string;
  description: string;
  tags: string[];
}

/** Everything the router knows about at routing time. */
export interface AvailableResources {
  agents: AgentSummary[];
  workflows: WorkflowSummary[];
  skills: SkillSummary[];
}

/** The router's decision — a discriminated union on `type`. */
export type RoutingDecision =
  | { type: 'agent'; agentId: string; reasoning: string; suggestedInput?: string }
  | { type: 'workflow'; workflowId: string; reasoning: string }
  | { type: 'no_match'; reasoning: string; suggestedCapabilities: string[] };
