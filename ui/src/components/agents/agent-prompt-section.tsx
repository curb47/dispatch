import FormSection from '../shared/form-section';
import { TextareaField } from '../shared/form-field';

type AgentPromptSectionProps = {
  systemPrompt: string;
  onFieldChange: (field: string, value: unknown) => void;
};

export default function AgentPromptSection({ systemPrompt, onFieldChange }: AgentPromptSectionProps) {
  return (
    <FormSection title="System Prompt">
      <TextareaField
        label="System Prompt"
        value={systemPrompt}
        onChange={(v) => onFieldChange('systemPrompt', v)}
        rows={6}
        placeholder="You are a helpful assistant..."
      />
    </FormSection>
  );
}
