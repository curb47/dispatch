import type { WorkflowStep } from '../../admin-types';
import { InputField, SelectField, TextareaField } from '../shared/form-field';
import StatusBadge from '../shared/status-badge';

type StepCardProps = {
  step: WorkflowStep;
  index: number;
  agents: { id: string; name: string }[];
  allSteps: WorkflowStep[];
  onChange: (updated: WorkflowStep) => void;
  onRemove: () => void;
};

export default function WorkflowStepCard({ step, index, agents, allSteps, onChange, onRemove }: StepCardProps) {
  const priorSteps = allSteps.filter((s) => s.id !== step.id);
  const agentOptions = [{ value: '', label: 'Select agent...' }, ...agents.map((a) => ({ value: a.id, label: a.name }))];

  function toggleDep(depId: string) {
    const deps = step.dependsOn.includes(depId)
      ? step.dependsOn.filter((d) => d !== depId)
      : [...step.dependsOn, depId];
    onChange({ ...step, dependsOn: deps });
  }

  return (
    <div className="border border-border bg-bg-elevated p-4 relative">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-6 h-6 bg-accent text-bg-primary font-pixel text-[8px] font-bold">
            {index + 1}
          </span>
          <input
            type="text"
            value={step.name}
            onChange={(e) => onChange({ ...step, name: e.target.value })}
            placeholder="Step name"
            className="bg-transparent text-sm font-medium text-text-primary outline-none border-b border-transparent focus:border-accent"
          />
          <span className={`font-pixel text-[8px] uppercase tracking-wider px-2 py-0.5 border ${
            step.type === 'agent' ? 'text-accent border-accent/30' : 'text-amber-400 border-amber-700/50'
          }`}>
            {step.type}
          </span>
        </div>
        <button type="button" onClick={onRemove} className="text-text-muted hover:text-error text-sm">&times;</button>
      </div>

      {step.type === 'agent' ? (
        <div className="grid grid-cols-2 gap-4 mb-3">
          <SelectField label="Agent" value={step.agentId ?? ''} onChange={(v) => onChange({ ...step, agentId: v })} options={agentOptions} />
          <InputField label="Task Description" value={step.task ?? ''} onChange={(v) => onChange({ ...step, task: v })} placeholder="What should this agent do?" />
        </div>
      ) : (
        <div className="mb-3">
          <TextareaField label="Prompt" value={step.prompt ?? ''} onChange={(v) => onChange({ ...step, prompt: v })} rows={2} placeholder="Review the output above..." />
        </div>
      )}

      <div className="flex flex-col gap-1">
        <span className="font-pixel text-[8px] uppercase tracking-wider text-text-muted">Depends on</span>
        {priorSteps.length === 0 ? (
          <span className="text-xs text-text-muted italic">(none &mdash; first step)</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {priorSteps.map((ps) => (
              <button
                key={ps.id}
                type="button"
                onClick={() => toggleDep(ps.id)}
                className={`px-2 py-0.5 text-xs border ${
                  step.dependsOn.includes(ps.id)
                    ? 'bg-accent/15 text-accent border-accent/40'
                    : 'text-text-muted border-border hover:text-text-secondary'
                }`}
              >
                {ps.name || `Step ${allSteps.indexOf(ps) + 1}`}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
