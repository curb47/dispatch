import { useState, type ReactNode } from 'react';

type FormSectionProps = {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
};

export default function FormSection({ title, defaultOpen = true, children }: FormSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border border-border rounded-sm bg-bg-card mb-3 sm:mb-4 sm:border-b sm:border-x-0 sm:rounded-none sm:bg-transparent">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 w-full text-left py-3 sm:py-2 px-4 sm:px-0 group hover:bg-bg-hover sm:hover:bg-transparent"
      >
        <span className="text-text-muted text-xs transition-transform duration-150" style={{ transform: open ? 'rotate(90deg)' : 'rotate(0deg)' }}>
          ▶
        </span>
        <span className="font-pixel text-[9px] sm:text-[10px] uppercase tracking-wider text-text-primary group-hover:text-accent">
          {title}
        </span>
      </button>
      {open && (
        <div className="pl-4 sm:pl-5 pr-4 sm:pr-0 pt-2 pb-3 sm:pb-0 flex flex-col gap-4">
          {children}
        </div>
      )}
    </div>
  );
}
