import { useState } from 'react';
import type { ToolCallInfo } from '../types';

const MAX_PREVIEW_LENGTH = 500;

type ToolCallCardProps = {
  toolCall: ToolCallInfo;
};

export default function ToolCallCard({ toolCall }: ToolCallCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [resultExpanded, setResultExpanded] = useState(false);

  const resultText = toolCall.result;
  const isLongResult = resultText != null && resultText.length > MAX_PREVIEW_LENGTH;
  const isWaiting = resultText == null;

  return (
    <div className="my-3 border border-border bg-bg-tool">
      {/* Header — pixel font tool name */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-4 py-2.5 hover:bg-bg-hover transition-colors"
      >
        <span className="font-pixel font-bold text-[8px] text-accent-warm uppercase">
          {toolCall.name}
        </span>
        {isWaiting && (
          <span className="thinking-dot inline-block w-1 h-1 rounded-full bg-accent-warm" />
        )}
        <span className="ml-auto font-pixel font-bold text-[8px] text-text-secondary">
          {expanded ? '[-]' : '[+]'}
        </span>
      </button>

      {expanded && (
        <div className="tool-expand border-t border-border">
          {/* Input args */}
          <div className="px-4 py-3">
            <div className="font-pixel font-bold text-[8px] text-text-secondary uppercase mb-2">
              Input
            </div>
            <pre className="text-xs font-mono text-text-secondary bg-bg-primary p-3 overflow-x-auto leading-relaxed">
              {JSON.stringify(toolCall.arguments, null, 2)}
            </pre>
          </div>

          {/* Output */}
          <div className="border-t border-border px-4 py-3">
            <div className="font-pixel font-bold text-[8px] text-text-secondary uppercase mb-2">
              Output
            </div>
            {isWaiting ? (
              <div className="flex items-center gap-1.5 py-1">
                <span className="thinking-dot inline-block w-1 h-1 rounded-full bg-text-muted" />
                <span
                  className="thinking-dot inline-block w-1 h-1 rounded-full bg-text-muted"
                  style={{ animationDelay: '0.16s' }}
                />
                <span
                  className="thinking-dot inline-block w-1 h-1 rounded-full bg-text-muted"
                  style={{ animationDelay: '0.32s' }}
                />
              </div>
            ) : (
              <>
                <pre className="text-xs font-mono text-text-secondary bg-bg-primary p-3 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {isLongResult && !resultExpanded
                    ? resultText.slice(0, MAX_PREVIEW_LENGTH) + '\u2026'
                    : resultText}
                </pre>
                {isLongResult && (
                  <button
                    type="button"
                    onClick={() => setResultExpanded(!resultExpanded)}
                    className="font-pixel font-bold text-[8px] text-text-secondary hover:text-text-primary mt-2 uppercase transition-colors"
                  >
                    {resultExpanded ? '[ Collapse ]' : '[ Expand ]'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
