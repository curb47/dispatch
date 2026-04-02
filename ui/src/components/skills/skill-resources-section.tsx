import type { SkillResource } from '../../admin-types';
import FormSection from '../shared/form-section';

type SkillResourcesSectionProps = {
  resources: SkillResource[];
  onChange: (resources: SkillResource[]) => void;
};

export default function SkillResourcesSection({ resources, onChange }: SkillResourcesSectionProps) {
  function updateResource(index: number, field: keyof SkillResource, value: string) {
    const updated = resources.map((r, i) => (i === index ? { ...r, [field]: value } : r));
    onChange(updated);
  }

  function removeResource(index: number) {
    onChange(resources.filter((_, i) => i !== index));
  }

  function addResource() {
    onChange([...resources, { name: '', content: '' }]);
  }

  return (
    <FormSection title="Resources">
      <div className="flex flex-col gap-4">
        {resources.map((resource, i) => (
          <div key={i} className="border border-border-subtle bg-bg-elevated p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <input
                type="text"
                value={resource.name}
                onChange={(e) => updateResource(i, 'name', e.target.value)}
                placeholder="Resource name"
                className="bg-bg-input border border-border px-2 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent outline-none flex-1 mr-2"
              />
              <button type="button" onClick={() => removeResource(i)} className="text-text-muted hover:text-error text-sm">&times;</button>
            </div>
            <textarea
              value={resource.content}
              onChange={(e) => updateResource(i, 'content', e.target.value)}
              rows={3}
              placeholder="Resource content..."
              className="w-full bg-bg-input border border-border px-2 py-1.5 text-sm text-text-primary font-mono placeholder:text-text-muted focus:border-accent outline-none resize-y"
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={addResource}
        className="text-xs text-text-muted hover:text-accent self-start mt-1"
      >
        + Add Resource
      </button>
    </FormSection>
  );
}
