import { useRef, useState } from 'react';

type ChatInputProps = {
  onSend: (message: string) => void;
  disabled: boolean;
  userMessages: string[];
};

export default function ChatInput({ onSend, disabled, userMessages }: ChatInputProps) {
  const [text, setText] = useState('');
  const historyIndexRef = useRef(-1);
  const draftRef = useRef('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText('');
    historyIndexRef.current = -1;
    draftRef.current = '';
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (userMessages.length === 0) return;

    e.preventDefault();

    const current = historyIndexRef.current;

    if (e.key === 'ArrowUp') {
      if (current === -1) draftRef.current = text;
      const next = Math.min(current + 1, userMessages.length - 1);
      historyIndexRef.current = next;
      setText(userMessages[userMessages.length - 1 - next]);
    } else {
      const next = current - 1;
      historyIndexRef.current = next;
      setText(next < 0 ? draftRef.current : userMessages[userMessages.length - 1 - next]);
    }
  }

  return (
    <div className="border-t border-border bg-bg-primary">
      <div className="max-w-2xl mx-auto px-4 sm:px-8 pt-3 sm:pt-4 pb-4 sm:pb-5">
        <span className="font-pixel text-[7px] sm:text-[8px] text-text-muted uppercase tracking-wider mb-2 block" aria-hidden="true">
          Message
        </span>
        <form onSubmit={handleSubmit} className="flex items-center gap-3">
          <input
            type="text"
            value={text}
            onChange={(e) => { setText(e.target.value); historyIndexRef.current = -1; }}
            onKeyDown={handleKeyDown}
            placeholder="Type your message here..."
            aria-label="Message"
            disabled={disabled}
            className="flex-1 bg-bg-input border border-border rounded-none px-4 py-3 text-sm text-text-primary placeholder-text-muted focus:border-accent focus:outline-none disabled:opacity-40 transition-colors"
          />
          <button
            type="submit"
            disabled={disabled || !text.trim()}
            className="font-pixel font-bold text-[11px] uppercase tracking-wider bg-accent text-white px-5 py-3 hover:bg-text-secondary active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
