import FormSection from '../shared/form-section';
import { SelectField } from '../shared/form-field';
import { MODEL_CATALOG } from '../../model-catalog';

type AgentModelSectionProps = {
  providerId: string;
  model: string;
  onFieldChange: (field: string, value: unknown) => void;
};

export default function AgentModelSection({ providerId, model, onFieldChange }: AgentModelSectionProps) {
  const providerOptions = MODEL_CATALOG.map((p) => ({ value: p.providerId, label: p.label }));
  const currentProvider = MODEL_CATALOG.find((p) => p.providerId === providerId) ?? MODEL_CATALOG[0];
  const modelOptions = currentProvider.models.map((m) => ({ value: m.id, label: m.label }));

  function handleProviderChange(newProvider: string) {
    onFieldChange('providerId', newProvider);
    const firstModel = MODEL_CATALOG.find((p) => p.providerId === newProvider)?.models[0];
    if (firstModel) onFieldChange('model', firstModel.id);
  }

  return (
    <FormSection title="Model">
      <div className="grid grid-cols-2 gap-4">
        <SelectField label="Provider" value={providerId} onChange={handleProviderChange} options={providerOptions} />
        <SelectField label="Model" value={model} onChange={(v) => onFieldChange('model', v)} options={modelOptions} />
      </div>
    </FormSection>
  );
}
