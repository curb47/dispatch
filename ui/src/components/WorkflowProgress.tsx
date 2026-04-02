import { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { WorkflowInfo, WorkflowStepInfo } from '../types';
import ToolCallCard from './ToolCallCard';

type WorkflowProgressProps = {
  workflow: WorkflowInfo;
  onApprove: (executionId: string, stepId: string, response: string) => void;
};

function StepStatusIcon({ status }: { status: WorkflowStepInfo['status'] }) {
  switch (status) {
    case 'pending':
      return (
        <div className="w-3 h-3 border-2 border-border-subtle" />
      );
    case 'running':
      return (
        <div className="w-3 h-3 bg-accent-warm step-pulse" />
      );
    case 'completed':
      return (
        <div className="w-3 h-3 bg-accent" />
      );
    case 'failed':
      return (
        <div className="w-3 h-3 bg-error" />
      );
    case 'waiting_for_approval':
      return (
        <div className="w-3 h-3 border-2 border-accent-warm bg-accent-warm/30 step-pulse" />
      );
  }
}

function ApprovalInput({ prompt, onSubmit }: { prompt: string; onSubmit: (response: string) => void }) {
  const [text, setText] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
    setText('');
  }

  return (
    <div className="mt-3 border border-accent-warm/40 bg-bg-card">
      <div className="px-4 py-3 border-b border-accent-warm/20">
        <span className="font-pixel font-bold text-[8px] text-accent-warm uppercase tracking-wider">
          Approval Required
        </span>
        <p className="mt-1 text-sm text-text-secondary">{prompt}</p>
      </div>
      <form onSubmit={handleSubmit} className="flex items-center gap-3 px-4 py-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type your response..."
          className="flex-1 bg-bg-input border border-border rounded-none px-3 py-2 text-sm text-text-primary placeholder-text-muted focus:border-accent-warm focus:outline-none transition-colors"
          autoFocus
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="font-pixel font-bold text-[9px] uppercase tracking-wider bg-accent-warm text-white px-4 py-2 hover:brightness-110 active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed transition-all"
        >
          Approve
        </button>
      </form>
    </div>
  );
}

function StepCard({ step, isLast, approval }: {
  step: WorkflowStepInfo;
  isLast: boolean;
  approval?: { prompt: string; onSubmit: (response: string) => void };
}) {
  const [expanded, setExpanded] = useState(step.status === 'running');
  const isActive = step.status === 'running';
  const isApproval = step.status === 'waiting_for_approval';
  const hasContent = step.content.length > 0 || step.toolCalls.length > 0;

  return (
    <div className="flex gap-4">
      {/* Timeline track */}
      <div className="flex flex-col items-center pt-1">
        <StepStatusIcon status={step.status} />
        {!isLast && (
          <div className={`w-px flex-1 mt-1 ${isActive || isApproval ? 'bg-accent-warm' : 'bg-border'}`} />
        )}
      </div>

      {/* Step content */}
      <div className="flex-1 pb-5 min-w-0">
        <button
          type="button"
          onClick={() => hasContent && setExpanded(!expanded)}
          className="flex items-center gap-2 w-full text-left"
        >
          <span className="font-pixel font-bold text-[8px] text-text-primary uppercase tracking-wider">
            {step.name}
          </span>
          {step.agentName && (
            <span className="font-pixel font-bold text-[8px] text-text-muted uppercase">
              {step.agentName}
            </span>
          )}
          {step.status === 'running' && (
            <span className="thinking-dot inline-block w-1.5 h-1.5 rounded-full bg-accent-warm" />
          )}
          {hasContent && (
            <span className="ml-auto font-pixel font-bold text-[8px] text-text-secondary">
              {expanded ? '[-]' : '[+]'}
            </span>
          )}
        </button>

        {step.status === 'failed' && step.error && (
          <div className="mt-2 font-pixel font-bold text-[8px] text-error uppercase">
            {step.error}
          </div>
        )}

        {expanded && hasContent && (
          <div className="step-expand mt-3 border border-border bg-bg-card">
            {step.content && (
              <div className="px-4 py-3 text-[15px] text-text-primary leading-relaxed">
                <div className="prose-chat">
                  <Markdown remarkPlugins={[remarkGfm]}>
                    {step.content}
                  </Markdown>
                </div>
              </div>
            )}

            {step.toolCalls.length > 0 && (
              <div className="px-4 pb-3">
                {step.toolCalls.map((tc) => (
                  <ToolCallCard key={tc.id} toolCall={tc} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Approval input */}
        {isApproval && approval && (
          <ApprovalInput prompt={approval.prompt} onSubmit={approval.onSubmit} />
        )}
      </div>
    </div>
  );
}

export default function WorkflowProgress({ workflow, onApprove }: WorkflowProgressProps) {
  const statusLabel = workflow.status === 'completed'
    ? 'Complete'
    : workflow.status === 'failed'
      ? 'Failed'
      : workflow.status === 'paused'
        ? 'Awaiting Approval'
        : 'Running';

  const completedCount = workflow.steps.filter((s) => s.status === 'completed').length;

  return (
    <div className="mt-4">
      {/* Workflow header */}
      <div className="flex items-center gap-3 mb-4">
        <span className="font-pixel font-bold text-[8px] text-text-secondary uppercase tracking-wider">
          Workflow
        </span>
        <div className="h-px flex-1 bg-border" />
        <span className="font-pixel font-bold text-[8px] text-text-muted uppercase">
          {completedCount}/{workflow.steps.length} steps
        </span>
        <span className={`font-pixel font-bold text-[8px] uppercase ${
          workflow.status === 'completed' ? 'text-accent' :
          workflow.status === 'failed' ? 'text-error' :
          'text-accent-warm'
        }`}>
          {statusLabel}
        </span>
      </div>

      {/* Step timeline */}
      <div>
        {workflow.steps.map((step, i) => {
          const approvalProps = (
            step.status === 'waiting_for_approval' &&
            workflow.approval &&
            workflow.executionId
          ) ? {
            prompt: workflow.approval.prompt,
            onSubmit: (response: string) => onApprove(workflow.executionId!, workflow.approval!.stepId, response),
          } : undefined;

          return (
            <StepCard
              key={step.id}
              step={step}
              isLast={i === workflow.steps.length - 1}
              approval={approvalProps}
            />
          );
        })}
      </div>
    </div>
  );
}
