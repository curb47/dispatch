import FormSection from '../shared/form-section';
import { InputField, SelectField } from '../shared/form-field';
import KeyValueEditor from '../shared/key-value-editor';

type HttpConfig = {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
};

type ToolConfigSectionProps = {
  config: HttpConfig;
  onConfigChange: (config: HttpConfig) => void;
};

const METHOD_OPTIONS = [
  { value: 'GET', label: 'GET' },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'PATCH', label: 'PATCH' },
  { value: 'DELETE', label: 'DELETE' },
];

export default function ToolConfigSection({ config, onConfigChange }: ToolConfigSectionProps) {
  const headers = config.headers ?? {};
  const headerPairs = Object.entries(headers).map(([key, value]) => ({ key, value }));

  function handleHeadersChange(pairs: { key: string; value: string }[]) {
    const newHeaders: Record<string, string> = {};
    for (const p of pairs) {
      if (p.key.trim()) newHeaders[p.key] = p.value;
    }
    onConfigChange({ ...config, headers: newHeaders });
  }

  return (
    <FormSection title="HTTP Configuration">
      <InputField
        label="URL Template"
        value={config.url ?? ''}
        onChange={(v) => onConfigChange({ ...config, url: v })}
        placeholder="https://api.example.com/{{param}}"
        hint="Use {{paramName}} for template variables"
      />
      <SelectField
        label="Method"
        value={config.method ?? 'GET'}
        onChange={(v) => onConfigChange({ ...config, method: v })}
        options={METHOD_OPTIONS}
      />
      <KeyValueEditor label="Headers" pairs={headerPairs} onChange={handleHeadersChange} />
    </FormSection>
  );
}
