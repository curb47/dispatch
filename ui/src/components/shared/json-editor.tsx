import { useState, useCallback } from 'react';
import FormField from './form-field';

type JsonEditorProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  hint?: string;
};

export default function JsonEditor({ label, value, onChange, rows = 8, hint }: JsonEditorProps) {
  const [error, setError] = useState<string | null>(null);

  const handleBlur = useCallback(() => {
    if (!value.trim()) {
      setError(null);
      return;
    }
    try {
      JSON.parse(value);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid JSON');
    }
  }, [value]);

  return (
    <FormField label={label} error={error ?? undefined} hint={error ? undefined : hint}>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={handleBlur}
        rows={rows}
        spellCheck={false}
        className={`w-full bg-bg-input border px-3 py-2 text-sm text-text-primary font-mono focus:border-accent outline-none resize-y ${
          error ? 'border-error' : 'border-border'
        }`}
      />
    </FormField>
  );
}
