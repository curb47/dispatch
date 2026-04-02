import { useResourceForm } from '../../hooks/use-resource-form';
import { skillClient } from '../../api/admin-client';
import type { AdminSkill, SkillResource } from '../../admin-types';
import FormSection from '../shared/form-section';
import { InputField, TextareaField } from '../shared/form-field';
import TagInput from '../shared/tag-input';
import SkillResourcesSection from './skill-resources-section';

type SkillFormPageProps = {
  id?: string;
  navigate: (to: string) => void;
};

const DEFAULTS: Partial<AdminSkill> = {
  name: '',
  description: '',
  instructions: '',
  resources: [],
  tags: [],
};

export default function SkillFormPage({ id, navigate }: SkillFormPageProps) {
  const form = useResourceForm<AdminSkill>({
    getFn: skillClient.get,
    createFn: skillClient.create,
    updateFn: skillClient.update,
    id,
    defaults: DEFAULTS,
  });

  async function handleSave() {
    const result = await form.submit();
    if (result) navigate('/admin/skills');
  }

  if (form.loading) return <div className="text-text-muted text-sm py-8 text-center">Loading...</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <button type="button" onClick={() => navigate('/admin/skills')} className="text-sm text-text-muted hover:text-accent">
          &larr; Back to Skills
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={handleSave} disabled={form.submitting} className="px-4 py-2 text-sm bg-accent text-bg-primary font-semibold hover:brightness-110 disabled:opacity-50">
            {form.submitting ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={() => navigate('/admin/skills')} className="px-4 py-2 text-sm text-text-muted border border-border hover:border-text-muted">
            Cancel
          </button>
        </div>
      </div>

      {form.error && (
        <div className="text-error text-sm mb-4 px-3 py-2 border border-error/30 bg-error/10">{form.error}</div>
      )}

      <div className="flex flex-col gap-2">
        <FormSection title="Identity">
          <InputField label="Name" value={(form.data.name as string) ?? ''} onChange={(v) => form.setField('name', v)} placeholder="e.g. travel-knowledge" />
          <InputField label="Description" value={(form.data.description as string) ?? ''} onChange={(v) => form.setField('description', v)} />
        </FormSection>

        <FormSection title="Instructions">
          <TextareaField
            label="Instructions"
            value={(form.data.instructions as string) ?? ''}
            onChange={(v) => form.setField('instructions', v)}
            rows={6}
            placeholder="When helping with this topic, always consider..."
          />
        </FormSection>

        <FormSection title="Tags">
          <TagInput
            label="Tags"
            tags={(form.data.tags as string[]) ?? []}
            onChange={(tags) => form.setField('tags', tags)}
          />
        </FormSection>

        <SkillResourcesSection
          resources={(form.data.resources as SkillResource[]) ?? []}
          onChange={(r) => form.setField('resources', r)}
        />
      </div>
    </div>
  );
}
