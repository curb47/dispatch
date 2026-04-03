import { useResourceForm } from '../../hooks/use-resource-form';
import { agentClient } from '../../api/admin-client';
import type { AdminAgent } from '../../admin-types';
import AgentIdentitySection from './agent-identity-section';
import AgentPromptSection from './agent-prompt-section';
import AgentModelSection from './agent-model-section';
import AgentLimitsSection from './agent-limits-section';
import AgentToolsSection from './agent-tools-section';
import AgentSkillsSection from './agent-skills-section';

type AgentFormPageProps = {
  id?: string;
  navigate: (to: string) => void;
};

const DEFAULTS: Partial<AdminAgent> = {
  name: '',
  description: '',
  systemPrompt: '',
  providerId: 'anthropic',
  model: 'claude-sonnet-4-6',
  maxIterations: 10,
  maxTokenBudget: 100000,
  timeoutMs: 300000,
  dataClassification: 'internal',
  capabilities: [],
};

export default function AgentFormPage({ id, navigate }: AgentFormPageProps) {
  const form = useResourceForm<AdminAgent>({
    getFn: agentClient.get,
    createFn: agentClient.create,
    updateFn: agentClient.update,
    id,
    defaults: DEFAULTS,
  });

  async function handleSave() {
    const result = await form.submit();
    if (result) navigate('/admin/agents');
  }

  if (form.loading) return <div className="text-text-muted text-sm py-8 text-center">Loading...</div>;

  const toolIds = (form.data.tools?.map((t) => t.id) ?? (form.data as Record<string, unknown>).toolIds as string[] | undefined) ?? [];
  const skillIds = (form.data.skills?.map((s) => s.id) ?? (form.data as Record<string, unknown>).skillIds as string[] | undefined) ?? [];

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6 gap-4">
        <button type="button" onClick={() => navigate('/admin/agents')} className="text-xs sm:text-sm text-text-muted hover:text-accent self-start">
          &larr; Back to Agents
        </button>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <button type="button" onClick={handleSave} disabled={form.submitting} className="px-3 sm:px-4 py-2 text-xs sm:text-sm bg-accent text-bg-primary font-semibold hover:brightness-110 disabled:opacity-50 order-2 sm:order-1">
            {form.submitting ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={() => navigate('/admin/agents')} className="px-3 sm:px-4 py-2 text-xs sm:text-sm text-text-muted border border-border hover:border-text-muted order-3 sm:order-2">
            Cancel
          </button>
        </div>
      </div>

      {form.error && (
        <div className="text-error text-sm mb-4 px-3 py-2 border border-error/30 bg-error/10">{form.error}</div>
      )}

      {/* Form sections */}
      <div className="flex flex-col gap-2">
        <AgentIdentitySection
          name={(form.data.name as string) ?? ''}
          description={(form.data.description as string) ?? ''}
          onFieldChange={form.setField}
        />
        <AgentPromptSection
          systemPrompt={(form.data.systemPrompt as string) ?? ''}
          onFieldChange={form.setField}
        />
        <AgentModelSection
          providerId={(form.data.providerId as string) ?? 'anthropic'}
          model={(form.data.model as string) ?? ''}
          onFieldChange={form.setField}
        />
        <AgentLimitsSection
          maxIterations={(form.data.maxIterations as number) ?? 10}
          maxTokenBudget={(form.data.maxTokenBudget as number) ?? 100000}
          timeoutMs={(form.data.timeoutMs as number) ?? 300000}
          dataClassification={(form.data.dataClassification as string) ?? 'internal'}
          onFieldChange={form.setField}
        />
        <AgentToolsSection selectedIds={toolIds} onFieldChange={form.setField} />
        <AgentSkillsSection selectedIds={skillIds} onFieldChange={form.setField} />
      </div>
    </div>
  );
}
