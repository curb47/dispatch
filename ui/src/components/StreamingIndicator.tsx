type StreamingIndicatorProps = {
  visible: boolean;
};

export default function StreamingIndicator({ visible }: StreamingIndicatorProps) {
  if (!visible) return null;

  return (
    <div className="message-enter max-w-2xl mx-auto px-4 sm:px-8 py-4">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <span className="thinking-dot inline-block w-1.5 h-1.5 rounded-full bg-text-muted" />
          <span
            className="thinking-dot inline-block w-1.5 h-1.5 rounded-full bg-text-muted"
            style={{ animationDelay: '0.16s' }}
          />
          <span
            className="thinking-dot inline-block w-1.5 h-1.5 rounded-full bg-text-muted"
            style={{ animationDelay: '0.32s' }}
          />
        </div>
        <span className="font-pixel font-bold text-[8px] text-text-secondary uppercase">
          Thinking
        </span>
      </div>
    </div>
  );
}
