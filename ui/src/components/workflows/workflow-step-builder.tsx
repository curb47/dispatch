import type { WorkflowStep } from '../../admin-types';
import WorkflowStepCard from './workflow-step-card';

type StepBuilderProps = {
  steps: WorkflowStep[];
  agents: { id: string; name: string }[];
  onChange: (steps: WorkflowStep[]) => void;
};

let stepCounter = 0;
function nextStepId(): string {
  stepCounter += 1;
  return `step-${Date.now()}-${stepCounter}`;
}

export default function WorkflowStepBuilder({ steps, agents, onChange }: StepBuilderProps) {
  function updateStep(index: number, updated: WorkflowStep) {
    onChange(steps.map((s, i) => (i === index ? updated : s)));
  }

  function removeStep(index: number) {
    const removedId = steps[index].id;
    const remaining = steps.filter((_, i) => i !== index)
      .map((s) => ({ ...s, dependsOn: s.dependsOn.filter((d) => d !== removedId) }));
    onChange(remaining);
  }

  function addAgentStep() {
    onChange([...steps, { id: nextStepId(), name: '', type: 'agent', agentId: '', task: '', dependsOn: [] }]);
  }

  function addApprovalStep() {
    onChange([...steps, { id: nextStepId(), name: '', type: 'approval', prompt: '', dependsOn: [] }]);
  }

  return (
    <div className="flex flex-col gap-3">
      {steps.map((step, i) => (
        <div key={step.id}>
          <WorkflowStepCard
            step={step}
            index={i}
            agents={agents}
            allSteps={steps}
            onChange={(updated) => updateStep(i, updated)}
            onRemove={() => removeStep(i)}
          />
          {i < steps.length - 1 && (
            <div className="flex justify-center py-1">
              <span className="text-text-muted text-xs">&#9660;</span>
            </div>
          )}
        </div>
      ))}
      <div className="flex gap-2 mt-2">
        <button type="button" onClick={addAgentStep} className="text-xs text-text-muted hover:text-accent border border-border px-3 py-1.5 hover:border-accent/50">
          + Agent Step
        </button>
        <button type="button" onClick={addApprovalStep} className="text-xs text-text-muted hover:text-accent border border-border px-3 py-1.5 hover:border-accent/50">
          + Approval Step
        </button>
      </div>
    </div>
  );
}
