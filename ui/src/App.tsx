import { useReducer, useRef, useState, useEffect } from 'react';
import { chatReducer } from './chat-reducer';
import { streamAgentResponse, streamAutoResponse, streamWorkflowResponse, approveWorkflowStep, fetchAgents, fetchWorkflows, type ClientContext } from './api/client';
import type { StreamEvent, HistoryMessage, Agent, Workflow } from './types';
import { AUTO_ID, isWorkflowSelection, extractWorkflowId } from './components/agent-picker';
import ChatHistory from './components/ChatHistory';
import ChatInput from './components/ChatInput';
import SettingsButton from './components/settings-button';
import SettingsModal from './components/settings-modal';
import { THEMES, loadThemeId, saveThemeId, applyTheme } from './themes';
import { loadModelOverride, saveModelOverride, type ModelOverride } from './model-catalog';

export default function App() {
  const [selectedId, setSelectedId] = useState(AUTO_ID);
  const [messages, dispatch] = useReducer(chatReducer, []);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [themeId, setThemeId] = useState(loadThemeId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelOverride, setModelOverride] = useState<ModelOverride>(loadModelOverride);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [lastRoutedAgent, setLastRoutedAgent] = useState<string | null>(null);

  useEffect(() => {
    applyTheme(THEMES[themeId]);
  }, [themeId]);

  useEffect(() => {
    Promise.all([
      fetchAgents().catch(() => [] as Agent[]),
      fetchWorkflows().catch(() => [] as Workflow[]),
    ]).then(([a, w]) => {
      setAgents(a);
      setWorkflows(w);
    }).finally(() => setAgentsLoading(false));
  }, []);

  function handleThemeChange(id: string) {
    setThemeId(id);
    saveThemeId(id);
  }

  function handleModelChange(override: ModelOverride) {
    setModelOverride(override);
    saveModelOverride(override);
  }

  function handleSelectionChange(id: string) {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    setSelectedId(id);
    setLastRoutedAgent(null);
    dispatch({ type: 'clear_messages' });
    setError(null);
  }

  function applySystemToolCall(name: string, args: Record<string, unknown>): void {
    if (name === 'set_model') {
      const providerId = args.providerId as string;
      const model = args.model as string;
      if (providerId && model) handleModelChange({ providerId, model });
    } else if (name === 'set_theme') {
      const id = args.themeId as string;
      if (id && THEMES[id]) handleThemeChange(id);
    }
  }

  function handleEvent(event: StreamEvent) {
    switch (event.type) {
      case 'text_delta':
        dispatch({ type: 'append_text', text: event.text });
        break;
      case 'tool_call':
        applySystemToolCall(event.name, event.arguments);
        dispatch({ type: 'add_tool_call', id: event.id, name: event.name, arguments: event.arguments });
        break;
      case 'tool_result':
        dispatch({ type: 'set_tool_result', id: event.id, content: event.content });
        break;
      case 'done':
        dispatch({ type: 'finish_streaming' });
        break;
      case 'error':
        dispatch({ type: 'set_error', error: event.error });
        break;
      case 'routing_decision': {
        setLastRoutedAgent(event.agentName ?? event.workflowName ?? null);
        const { type: _, ...routingFields } = event;
        dispatch({ type: 'set_routing_info', ...routingFields });
        break;
      }
      case 'workflow_started':
        dispatch({ type: 'workflow_started', executionId: event.executionId });
        break;
      case 'step_started':
        dispatch({ type: 'step_started', stepId: event.stepId, stepName: event.stepName, agentName: event.agentName });
        break;
      case 'step_agent_event':
        handleStepAgentEvent(event.stepId, event.event);
        break;
      case 'step_completed':
        dispatch({ type: 'step_completed', stepId: event.stepId, output: event.output });
        break;
      case 'step_failed':
        dispatch({ type: 'step_failed', stepId: event.stepId, error: event.error });
        break;
      case 'step_approval_requested':
        dispatch({ type: 'step_approval_requested', stepId: event.stepId, stepName: event.stepName, prompt: event.prompt, priorOutput: event.priorOutput });
        break;
      case 'workflow_paused':
        dispatch({ type: 'workflow_paused', executionId: event.executionId, pendingStepId: event.pendingStepId });
        break;
      case 'workflow_completed':
        dispatch({ type: 'workflow_completed' });
        break;
      case 'workflow_failed':
        dispatch({ type: 'workflow_failed', error: event.error });
        break;
    }
  }

  function handleStepAgentEvent(stepId: string, event: StreamEvent) {
    switch (event.type) {
      case 'text_delta':
        dispatch({ type: 'step_append_text', stepId, text: event.text });
        break;
      case 'tool_call':
        dispatch({ type: 'step_add_tool_call', stepId, id: event.id, name: event.name, arguments: event.arguments });
        break;
      case 'tool_result':
        dispatch({ type: 'step_set_tool_result', stepId, toolCallId: event.id, content: event.content });
        break;
    }
  }

  async function handleApprove(executionId: string, stepId: string, response: string) {
    if (isStreaming) return;

    dispatch({ type: 'workflow_resumed' });
    setIsStreaming(true);
    setError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      await approveWorkflowStep(executionId, stepId, response, handleEvent, controller.signal);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const message = err instanceof Error ? err.message : 'Unknown error';
      dispatch({ type: 'set_error', error: message });
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  }

  async function handleSend(input: string) {
    if (isStreaming) return;

    const history: HistoryMessage[] = messages
      .filter((m) => !m.isStreaming && m.content)
      .map((m) => ({ role: m.role, content: m.content }));

    dispatch({ type: 'add_user_message', content: input });
    dispatch({ type: 'start_assistant_message' });
    setIsStreaming(true);
    setError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const context: ClientContext = {
      modelOverride: modelOverride ?? null,
      themeId,
      selectedAgentId: selectedId === AUTO_ID ? null : selectedId,
      selectedAgentName: agents.find((a) => a.id === selectedId)?.name ?? null,
      lastRoutedAgent,
    };

    try {
      if (isWorkflowSelection(selectedId)) {
        const workflowId = extractWorkflowId(selectedId);
        await streamWorkflowResponse(workflowId, { query: input }, handleEvent, controller.signal, modelOverride, context);
      } else if (selectedId === AUTO_ID) {
        await streamAutoResponse(input, history, handleEvent, controller.signal, modelOverride, context);
      } else {
        await streamAgentResponse(selectedId, input, history, handleEvent, controller.signal, modelOverride, context);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const message = err instanceof Error ? err.message : 'Unknown error';
      dispatch({ type: 'set_error', error: message });
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  }

  return (
    <div className="flex flex-col h-dvh bg-bg-primary text-text-primary">
      {/* Header */}
      <header className="flex items-center justify-between px-4 sm:px-8 py-4 sm:py-5 border-b border-border">
        <h1 className="font-pixel font-bold text-sm tracking-wider uppercase">
          Dispatch
        </h1>
        <SettingsButton
          onOpen={() => setSettingsOpen(true)}
          selectedId={selectedId}
          agents={agents}
          workflows={workflows}
          themeId={themeId}
          modelOverride={modelOverride}
        />
      </header>

      {/* Error */}
      {error && (
        <div className="px-4 sm:px-8 py-3 border-b border-border">
          <span className="font-pixel font-bold text-[9px] text-error uppercase">{error}</span>
        </div>
      )}

      {/* Chat */}
      <ChatHistory messages={messages} isStreaming={isStreaming} onApprove={handleApprove} />

      {/* Input */}
      <ChatInput
        onSend={handleSend}
        disabled={isStreaming}
        userMessages={messages.filter((m) => m.role === 'user' && !m.isStreaming && m.content).map((m) => m.content)}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        themeId={themeId}
        onThemeChange={handleThemeChange}
        agents={agents}
        workflows={workflows}
        selectedId={selectedId}
        onAgentChange={handleSelectionChange}
        agentsLoading={agentsLoading}
        modelOverride={modelOverride}
        onModelChange={handleModelChange}
      />
    </div>
  );
}
