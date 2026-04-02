import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '../hooks/use-focus-trap';
import ThemePicker from './theme-picker';
import AgentPicker from './agent-picker';
import ModelPicker from './model-picker';
import type { Agent, Workflow } from '../types';
import type { ModelOverride } from '../model-catalog';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  themeId: string;
  onThemeChange: (id: string) => void;
  agents: Agent[];
  workflows: Workflow[];
  selectedId: string;
  onAgentChange: (id: string) => void;
  agentsLoading: boolean;
  modelOverride: ModelOverride;
  onModelChange: (override: ModelOverride) => void;
}

export default function SettingsModal({
  isOpen,
  onClose,
  themeId,
  onThemeChange,
  agents,
  workflows,
  selectedId,
  onAgentChange,
  agentsLoading,
  modelOverride,
  onModelChange,
}: SettingsModalProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  useFocusTrap(contentRef, isOpen, onClose);

  if (!isOpen) return null;

  function handleAgentChange(id: string) {
    onAgentChange(id);
    onClose();
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Content */}
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="modal-enter relative z-10 w-full max-w-lg mx-4 max-h-[85vh] flex flex-col bg-bg-elevated border border-border"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <h2 className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-primary">
            Settings
          </h2>
          <button
            onClick={onClose}
            className="font-pixel font-bold text-[9px] uppercase tracking-wider text-text-muted hover:text-text-primary transition-colors px-2 py-1"
            aria-label="Close settings"
          >
            ✕
          </button>
        </div>

        {/* Sections */}
        <div className="overflow-y-auto px-5 py-5 space-y-6">
          <ThemePicker currentThemeId={themeId} onSelect={onThemeChange} />
          <div className="border-t border-border-subtle" />
          <AgentPicker
            agents={agents}
            workflows={workflows}
            selectedId={selectedId}
            onSelect={handleAgentChange}
            loading={agentsLoading}
          />
          <div className="border-t border-border-subtle" />
          <ModelPicker override={modelOverride} onChange={onModelChange} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
