import { useState, type ReactNode } from 'react';

type FormSectionProps = {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
};

export default function FormSection({ title, defaultOpen = true, children }: FormSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-border-subtle pb-4">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 w-full text-left py-2 group"
      >
        <span className="text-text-muted text-xs transition-transform duration-150" style={{ transform: open ? 'rotate(90deg)' : 'rotate(0deg)' }}>
          ▶
        </span>
        <span className="font-pixel text-[10px] uppercase tracking-wider text-text-primary group-hover:text-accent">
          {title}
        </span>
      </button>
      {open && (
        <div className="pl-5 pt-2 flex flex-col gap-4">
          {children}
        </div>
      )}
    </div>
  );
}
