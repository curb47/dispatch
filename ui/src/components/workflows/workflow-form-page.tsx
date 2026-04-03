import { useState, useEffect } from 'react';
import { useResourceForm } from '../../hooks/use-resource-form';
import { workflowClient, agentClient } from '../../api/admin-client';
import type { AdminWorkflow, WorkflowStep } from '../../admin-types';
import FormSection from '../shared/form-section';
import { InputField } from '../shared/form-field';
import WorkflowStepBuilder from './workflow-step-builder';

type WorkflowFormPageProps = {
  id?: string;
  navigate: (to: string) => void;
};

const DEFAULTS: Partial<AdminWorkflow> = {
  name: '',
  description: '',
  steps: [],
  trigger: { type: 'manual' },
};

type ServerStep = {
  id: string;
  name: string;
  type: 'agent' | 'approval';
  dependsOn: string[];
  config?: { agentDefinitionId?: string; taskDescription?: string; prompt?: string };
  agentId?: string;
  task?: string;
  prompt?: string;
};

function serverStepToUI(step: ServerStep): WorkflowStep {
  if (step.config) {
    return {
      id: step.id,
      name: step.name,
      type: step.type,
      agentId: step.config.agentDefinitionId,
      task: step.config.taskDescription,
      prompt: step.config.prompt,
      dependsOn: step.dependsOn,
    };
  }
  return step as WorkflowStep;
}

function uiStepToServer(step: WorkflowStep): ServerStep {
  const base = { id: step.id, name: step.name, type: step.type, dependsOn: step.dependsOn };
  if (step.type === 'agent') {
    return { ...base, config: { agentDefinitionId: step.agentId ?? '', taskDescription: step.task ?? '' } };
  }
  return { ...base, config: { prompt: step.prompt ?? '' } };
}

async function getWorkflow(wfId: string): Promise<AdminWorkflow> {
  const wf = await workflowClient.get(wfId);
  return { ...wf, steps: ((wf.steps ?? []) as unknown as ServerStep[]).map(serverStepToUI) } as AdminWorkflow;
}

function createWorkflow(data: Partial<AdminWorkflow>): Promise<AdminWorkflow> {
  const payload = { ...data, steps: ((data.steps ?? []) as WorkflowStep[]).map(uiStepToServer) };
  return workflowClient.create(payload as Partial<AdminWorkflow>);
}

function updateWorkflow(wfId: string, data: Partial<AdminWorkflow>): Promise<AdminWorkflow> {
  const payload = { ...data, steps: ((data.steps ?? []) as WorkflowStep[]).map(uiStepToServer) };
  return workflowClient.update(wfId, payload as Partial<AdminWorkflow>);
}

export default function WorkflowFormPage({ id, navigate }: WorkflowFormPageProps) {
  const form = useResourceForm<AdminWorkflow>({
    getFn: getWorkflow,
    createFn: createWorkflow,
    updateFn: updateWorkflow,
    id,
    defaults: DEFAULTS,
  });

  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    agentClient.list({ status: 'active' })
      .then((items) => setAgents(items.map((a) => ({ id: a.id, name: a.name }))))
      .catch(() => setAgents([]));
  }, []);

  async function handleSave() {
    const result = await form.submit();
    if (result) navigate('/admin/workflows');
  }

  if (form.loading) return <div className="text-text-muted text-sm py-8 text-center">Loading...</div>;

  const triggerType = ((form.data.trigger as Record<string, unknown>)?.type as string) ?? 'manual';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <button type="button" onClick={() => navigate('/admin/workflows')} className="text-sm text-text-muted hover:text-accent">
          &larr; Back to Workflows
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={handleSave} disabled={form.submitting} className="px-4 py-2 text-sm bg-accent text-bg-primary font-semibold hover:brightness-110 disabled:opacity-50">
            {form.submitting ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={() => navigate('/admin/workflows')} className="px-4 py-2 text-sm text-text-muted border border-border hover:border-text-muted">
            Cancel
          </button>
        </div>
      </div>

      {form.error && (
        <div className="text-error text-sm mb-4 px-3 py-2 border border-error/30 bg-error/10">{form.error}</div>
      )}

      <div className="flex flex-col gap-2">
        <FormSection title="Identity">
          <InputField label="Name" value={(form.data.name as string) ?? ''} onChange={(v) => form.setField('name', v)} placeholder="e.g. trip-advisor-workflow" />
          <InputField label="Description" value={(form.data.description as string) ?? ''} onChange={(v) => form.setField('description', v)} />
          <div className="flex items-center gap-2">
            <span className="font-pixel text-[9px] uppercase tracking-wider text-text-secondary">Trigger:</span>
            <span className="font-pixel text-[8px] uppercase tracking-wider text-text-muted border border-border px-2 py-0.5">{triggerType}</span>
          </div>
        </FormSection>

        <FormSection title="Steps">
          <WorkflowStepBuilder
            steps={(form.data.steps as WorkflowStep[]) ?? []}
            agents={agents}
            onChange={(steps) => form.setField('steps', steps)}
          />
        </FormSection>
      </div>
    </div>
  );
}
