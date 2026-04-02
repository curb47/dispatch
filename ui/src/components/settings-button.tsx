import { THEMES } from '../themes';
import type { Agent, Workflow } from '../types';
import type { ModelOverride } from '../model-catalog';
import { isWorkflowSelection, AUTO_ID } from './agent-picker';
import { MODEL_CATALOG } from '../model-catalog';

interface SettingsButtonProps {
  onOpen: () => void;
  selectedId: string;
  agents: Agent[];
  workflows: Workflow[];
  themeId: string;
  modelOverride: ModelOverride;
}

function resolveSelectionLabel(
  selectedId: string,
  agents: Agent[],
  workflows: Workflow[],
): string {
  if (selectedId === AUTO_ID) return 'Auto';
  if (isWorkflowSelection(selectedId)) {
    const id = selectedId.slice('workflow:'.length);
    return workflows.find((w) => w.id === id)?.name ?? 'Workflow';
  }
  return agents.find((a) => a.id === selectedId)?.name ?? 'Agent';
}

function resolveModelLabel(override: ModelOverride): string | null {
  if (!override) return null;
  for (const group of MODEL_CATALOG) {
    const model = group.models.find((m) => m.id === override.model);
    if (model) return model.label;
  }
  return override.model;
}

export default function SettingsButton({
  onOpen,
  selectedId,
  agents,
  workflows,
  themeId,
  modelOverride,
}: SettingsButtonProps) {
  const agentLabel = resolveSelectionLabel(selectedId, agents, workflows);
  const modelLabel = resolveModelLabel(modelOverride);
  const themeLabel = THEMES[themeId]?.label ?? themeId;
  const summary = modelLabel ? `${agentLabel} · ${modelLabel}` : `${agentLabel} · ${themeLabel}`;

  return (
    <button
      onClick={onOpen}
      className="flex items-center gap-2 text-text-muted hover:text-text-primary transition-colors"
      title="Open settings"
    >
      <span className="font-pixel font-bold text-[9px] uppercase tracking-wider hidden sm:inline">
        {summary}
      </span>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    </button>
  );
}
