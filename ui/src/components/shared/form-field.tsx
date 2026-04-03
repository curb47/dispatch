import type { ReactNode } from 'react';

type FormFieldProps = {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
};

export default function FormField({ label, error, hint, children }: FormFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="font-pixel text-[9px] uppercase tracking-wider text-text-secondary">
        {label}
      </label>
      {children}
      {error && (
        <span className="text-xs text-error">{error}</span>
      )}
      {hint && !error && (
        <span className="text-xs text-text-muted">{hint}</span>
      )}
    </div>
  );
}

type InputProps = {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: 'text' | 'number';
  placeholder?: string;
  error?: string;
  hint?: string;
};

export function InputField({ label, value, onChange, type = 'text', placeholder, error, hint }: InputProps) {
  return (
    <FormField label={label} error={error} hint={hint}>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-bg-input border border-border px-3 py-3 sm:py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-accent outline-none min-h-11 sm:min-h-auto"
      />
    </FormField>
  );
}

type SelectProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  error?: string;
};

export function SelectField({ label, value, onChange, options, error }: SelectProps) {
  return (
    <FormField label={label} error={error}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-bg-input border border-border px-3 py-2 text-sm text-text-primary focus:border-accent outline-none"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </FormField>
  );
}

type TextareaProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  error?: string;
  hint?: string;
};

export function TextareaField({ label, value, onChange, rows = 4, placeholder, error, hint }: TextareaProps) {
  return (
    <FormField label={label} error={error} hint={hint}>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className="w-full bg-bg-input border border-border px-3 py-2 text-sm text-text-primary font-mono placeholder:text-text-muted focus:border-accent outline-none resize-y"
      />
    </FormField>
  );
}
