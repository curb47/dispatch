import FormSection from '../shared/form-section';
import { InputField, SelectField } from '../shared/form-field';

type AgentLimitsSectionProps = {
  maxIterations: number;
  maxTokenBudget: number;
  timeoutMs: number;
  dataClassification: string;
  onFieldChange: (field: string, value: unknown) => void;
};

const CLASSIFICATION_OPTIONS = [
  { value: 'public', label: 'Public' },
  { value: 'internal', label: 'Internal' },
  { value: 'confidential', label: 'Confidential' },
  { value: 'restricted', label: 'Restricted' },
];

export default function AgentLimitsSection({
  maxIterations, maxTokenBudget, timeoutMs, dataClassification, onFieldChange,
}: AgentLimitsSectionProps) {
  return (
    <FormSection title="Execution Limits">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <InputField
          label="Max Iterations"
          type="number"
          value={maxIterations}
          onChange={(v) => onFieldChange('maxIterations', Number(v))}
        />
        <InputField
          label="Token Budget"
          type="number"
          value={maxTokenBudget}
          onChange={(v) => onFieldChange('maxTokenBudget', Number(v))}
        />
        <InputField
          label="Timeout (ms)"
          type="number"
          value={timeoutMs}
          onChange={(v) => onFieldChange('timeoutMs', Number(v))}
        />
        <SelectField
          label="Classification"
          value={dataClassification}
          onChange={(v) => onFieldChange('dataClassification', v)}
          options={CLASSIFICATION_OPTIONS}
        />
      </div>
    </FormSection>
  );
}
