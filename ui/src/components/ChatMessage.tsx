import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ChatMessage as ChatMessageType } from '../types';
import ToolCallCard from './ToolCallCard';
import WorkflowProgress from './WorkflowProgress';

type ChatMessageProps = {
  message: ChatMessageType;
  onApprove: (executionId: string, stepId: string, response: string) => void;
};

function routingLabel(info: ChatMessageType['routingInfo']): string {
  if (!info) return '';
  if (info.workflowName) return `Workflow: ${info.workflowName}`;
  if (info.agentName) return `Dispatched to ${info.agentName}`;
  return 'Routing';
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function ChatMessage({ message, onApprove }: ChatMessageProps) {
  const isUser = message.role === 'user';
  const isWorkflow = !!message.workflow;

  return (
    <div className="message-enter">
      {/* Routing dispatch banner */}
      {message.routingInfo && (
        <div className="dispatch-enter max-w-2xl mx-auto px-4 sm:px-8 pt-3 pb-1">
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="font-pixel font-bold text-[8px] text-text-secondary uppercase">
              {routingLabel(message.routingInfo)}
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>
        </div>
      )}

      <div className="max-w-2xl mx-auto px-4 sm:px-8 py-2">
        <div className={isUser ? 'sm:pl-16' : 'sm:pr-16'}>
          <div className={`px-5 py-4 border-l-4 ${isUser ? 'bg-bg-user border-accent' : 'bg-bg-card border border-border border-l-text-secondary'}`}>
            {/* Role label + timestamp */}
            <div className="flex items-baseline justify-between mb-2">
              <span className="font-pixel font-bold text-[8px] text-text-primary uppercase tracking-wider">
                {isUser ? 'You' : isWorkflow ? 'Workflow' : 'Assistant'}
              </span>
              {message.timestamp && (
                <span className="font-pixel text-[7px] text-text-muted">
                  {formatTime(message.timestamp)}
                </span>
              )}
            </div>

            {/* Content blocks in chronological order */}
            {isUser ? (
              message.content && (
                <div className="text-[15px] text-text-primary leading-relaxed">
                  <span className="whitespace-pre-wrap">{message.content}</span>
                </div>
              )
            ) : (
              !isWorkflow && message.contentBlocks.map((block, i) => {
                if (block.type === 'text') {
                  return (
                    <div key={`text-${i}-${block.text.length}`} className="text-[15px] text-text-primary leading-relaxed">
                      <div className="prose-chat">
                        <Markdown remarkPlugins={[remarkGfm]}>
                          {block.text}
                        </Markdown>
                      </div>
                      {message.isStreaming && i === message.contentBlocks.length - 1 && (
                        <span className="streaming-cursor text-accent-warm font-bold ml-0.5">
                          _
                        </span>
                      )}
                    </div>
                  );
                }
                const tc = message.toolCalls.find((t) => t.id === block.toolCallId);
                if (!tc) return null;
                return (
                  <div key={block.toolCallId} className="mt-4">
                    <ToolCallCard toolCall={tc} />
                  </div>
                );
              })
            )}

            {/* Fallback for assistant messages with content but no contentBlocks (legacy) */}
            {!isUser && !isWorkflow && message.contentBlocks.length === 0 && message.content && (
              <div className="text-[15px] text-text-primary leading-relaxed">
                <div className="prose-chat">
                  <Markdown remarkPlugins={[remarkGfm]}>
                    {message.content}
                  </Markdown>
                </div>
              </div>
            )}

            {/* Workflow progress */}
            {message.workflow && (
              <WorkflowProgress workflow={message.workflow} onApprove={onApprove} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
