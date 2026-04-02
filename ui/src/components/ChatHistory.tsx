import { useCallback, useEffect, useRef } from 'react';
import type { ChatMessage as ChatMessageType } from '../types';
import ChatMessage from './ChatMessage';
import StreamingIndicator from './StreamingIndicator';

const SCROLL_THRESHOLD = 40;

type ChatHistoryProps = {
  messages: ChatMessageType[];
  isStreaming: boolean;
  onApprove: (executionId: string, stepId: string, response: string) => void;
};

export default function ChatHistory({ messages, isStreaming, onApprove }: ChatHistoryProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom <= SCROLL_THRESHOLD;
  }, []);

  useEffect(() => {
    if (isNearBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'instant' });
    }
  }, [messages, isStreaming]);

  const lastMessage = messages[messages.length - 1];
  const showIndicator =
    isStreaming && (!lastMessage || lastMessage.role !== 'assistant' || !lastMessage.content);

  return (
    <div ref={containerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
      {messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-full gap-6 px-8">
          <div className="font-pixel font-bold text-4xl text-text-muted select-none">
            {'>'}_
          </div>
          <div className="text-center space-y-2">
            <div className="font-pixel font-bold text-[11px] text-text-secondary uppercase tracking-wider">
              Ready for input
            </div>
            <div className="text-sm text-text-muted">
              Send a message and the platform will route it
            </div>
          </div>
        </div>
      ) : (
        <div className="py-6">
          {messages.map((msg) => (
            <ChatMessage key={msg.id} message={msg} onApprove={onApprove} />
          ))}
        </div>
      )}

      <StreamingIndicator visible={showIndicator} />
      <div ref={bottomRef} />
    </div>
  );
}
