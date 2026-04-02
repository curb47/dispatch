import { useState, type KeyboardEvent } from 'react';

type TagInputProps = {
  label: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
};

export default function TagInput({ label, tags, onChange, placeholder = 'Add tag...' }: TagInputProps) {
  const [input, setInput] = useState('');

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && input.trim()) {
      e.preventDefault();
      const tag = input.trim().toLowerCase();
      if (!tags.includes(tag)) onChange([...tags, tag]);
      setInput('');
    } else if (e.key === 'Backspace' && !input && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  }

  function removeTag(tag: string) {
    onChange(tags.filter((t) => t !== tag));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label className="font-pixel text-[9px] uppercase tracking-wider text-text-secondary">{label}</label>
      <div className="flex flex-wrap items-center gap-1.5 bg-bg-input border border-border px-2 py-1.5 min-h-[36px]">
        {tags.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-1 bg-accent/15 text-accent border border-accent/30 px-2 py-0.5 text-xs">
            {tag}
            <button type="button" onClick={() => removeTag(tag)} className="text-accent/60 hover:text-accent ml-0.5">&times;</button>
          </span>
        ))}
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={tags.length === 0 ? placeholder : ''}
          className="bg-transparent text-sm text-text-primary outline-none flex-1 min-w-[80px] placeholder:text-text-muted"
        />
      </div>
    </div>
  );
}
