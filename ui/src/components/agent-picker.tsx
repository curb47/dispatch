import type { Agent, Workflow } from '../types';

export const AUTO_ID = 'auto';
export const WORKFLOW_PREFIX = 'workflow:';

export function isWorkflowSelection(id: string): boolean {
  return id.startsWith(WORKFLOW_PREFIX);
}

export function extractWorkflowId(id: string): string {
  return id.slice(WORKFLOW_PREFIX.length);
}

interface AgentPickerProps {
  agents: Agent[];
  workflows: Workflow[];
  selectedId: string;
  onSelect: (id: string) => void;
  loading: boolean;
}

interface PickerItemProps {
  id: string;
  name: string;
  description: string;
  isSelected: boolean;
  onSelect: (id: string) => void;
}

function PickerItem({ id, name, description, isSelected, onSelect }: PickerItemProps) {
  return (
    <button
      onClick={() => onSelect(id)}
      className={`w-full text-left px-3 py-2.5 border transition-colors hover:bg-bg-hover ${
        isSelected ? 'border-accent bg-bg-hover' : 'border-transparent'
      }`}
    >
      <div className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-primary">
        {name}
      </div>
      {description && (
        <div className="text-xs text-text-muted mt-0.5 truncate">{description}</div>
      )}
    </button>
  );
}

export default function AgentPicker({ agents, workflows, selectedId, onSelect, loading }: AgentPickerProps) {
  return (
    <div>
      <p className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-muted mb-3">
        Agent / Workflow
      </p>

      {loading ? (
        <span className="font-pixel font-bold text-[9px] text-text-muted uppercase">Loading...</span>
      ) : (
        <div className="space-y-1 max-h-48 overflow-y-auto">
          <PickerItem
            id={AUTO_ID}
            name="Auto Route"
            description="Automatically select the best agent for your query"
            isSelected={selectedId === AUTO_ID}
            onSelect={onSelect}
          />

          {agents.length > 0 && (
            <>
              <p className="font-pixel font-bold text-[8px] uppercase tracking-wider text-text-muted px-3 pt-2 pb-1">
                Agents
              </p>
              {agents.map((agent) => (
                <PickerItem
                  key={agent.id}
                  id={agent.id}
                  name={agent.name}
                  description={agent.description}
                  isSelected={selectedId === agent.id}
                  onSelect={onSelect}
                />
              ))}
            </>
          )}

          {workflows.length > 0 && (
            <>
              <p className="font-pixel font-bold text-[8px] uppercase tracking-wider text-text-muted px-3 pt-2 pb-1">
                Workflows
              </p>
              {workflows.map((wf) => (
                <PickerItem
                  key={wf.id}
                  id={`${WORKFLOW_PREFIX}${wf.id}`}
                  name={wf.name}
                  description={wf.description}
                  isSelected={selectedId === `${WORKFLOW_PREFIX}${wf.id}`}
                  onSelect={onSelect}
                />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
