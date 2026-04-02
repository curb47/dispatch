import { useResourceForm } from '../../hooks/use-resource-form';
import { toolClient } from '../../api/admin-client';
import type { AdminTool } from '../../admin-types';
import FormSection from '../shared/form-section';
import { InputField } from '../shared/form-field';
import JsonEditor from '../shared/json-editor';
import ToolConfigSection from './tool-config-section';

type ToolFormPageProps = {
  id?: string;
  navigate: (to: string) => void;
};

const DEFAULTS: Partial<AdminTool> = {
  name: '',
  description: '',
  type: 'http',
  inputSchema: {},
  config: { url: '', method: 'GET', headers: {} },
  timeoutMs: 30000,
};

export default function ToolFormPage({ id, navigate }: ToolFormPageProps) {
  const form = useResourceForm<AdminTool>({
    getFn: toolClient.get,
    createFn: toolClient.create,
    updateFn: toolClient.update,
    id,
    defaults: DEFAULTS,
  });

  async function handleSave() {
    // Parse inputSchema from string if needed
    const data = { ...form.data };
    if (typeof data.inputSchema === 'string') {
      try { data.inputSchema = JSON.parse(data.inputSchema as unknown as string); } catch { /* validation handled by JsonEditor */ }
    }
    const result = form.isNew
      ? await toolClient.create(data)
      : await toolClient.update(id!, data);
    if (result) navigate('/admin/tools');
  }

  if (form.loading) return <div className="text-text-muted text-sm py-8 text-center">Loading...</div>;

  const toolType = (form.data.type as string) ?? 'http';
  const config = (form.data.config ?? {}) as Record<string, unknown>;
  const inputSchemaStr = typeof form.data.inputSchema === 'string'
    ? form.data.inputSchema
    : JSON.stringify(form.data.inputSchema ?? {}, null, 2);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <button type="button" onClick={() => navigate('/admin/tools')} className="text-sm text-text-muted hover:text-accent">
          &larr; Back to Tools
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={handleSave} disabled={form.submitting} className="px-4 py-2 text-sm bg-accent text-bg-primary font-semibold hover:brightness-110 disabled:opacity-50">
            {form.submitting ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={() => navigate('/admin/tools')} className="px-4 py-2 text-sm text-text-muted border border-border hover:border-text-muted">
            Cancel
          </button>
        </div>
      </div>

      {form.error && (
        <div className="text-error text-sm mb-4 px-3 py-2 border border-error/30 bg-error/10">{form.error}</div>
      )}

      <div className="flex flex-col gap-2">
        <FormSection title="Identity">
          <InputField label="Name" value={(form.data.name as string) ?? ''} onChange={(v) => form.setField('name', v)} placeholder="e.g. wttr-weather" />
          <InputField label="Description" value={(form.data.description as string) ?? ''} onChange={(v) => form.setField('description', v)} />
        </FormSection>

        <FormSection title="Type">
          <div className="flex gap-4">
            {(['http', 'builtin'] as const).map((t) => (
              <label key={t} className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="toolType" checked={toolType === t} onChange={() => form.setField('type', t)} className="accent-accent" />
                <span className="text-sm text-text-primary capitalize">{t === 'http' ? 'HTTP Tool' : 'Builtin'}</span>
              </label>
            ))}
          </div>
        </FormSection>

        {toolType === 'http' && (
          <ToolConfigSection config={config} onConfigChange={(c) => form.setField('config', c)} />
        )}

        <FormSection title="Input Schema">
          <JsonEditor
            label="JSON Schema"
            value={inputSchemaStr}
            onChange={(v) => form.setField('inputSchema', v)}
            hint="Defines the parameters this tool accepts"
          />
        </FormSection>
      </div>
    </div>
  );
}
