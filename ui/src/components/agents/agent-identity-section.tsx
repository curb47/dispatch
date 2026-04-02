import FormSection from '../shared/form-section';
import { InputField } from '../shared/form-field';

type AgentIdentitySectionProps = {
  name: string;
  description: string;
  onFieldChange: (field: string, value: unknown) => void;
};

export default function AgentIdentitySection({ name, description, onFieldChange }: AgentIdentitySectionProps) {
  return (
    <FormSection title="Identity">
      <InputField label="Name" value={name} onChange={(v) => onFieldChange('name', v)} placeholder="e.g. weather-agent" />
      <InputField label="Description" value={description} onChange={(v) => onFieldChange('description', v)} placeholder="What does this agent do?" />
    </FormSection>
  );
}
