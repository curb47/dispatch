import { useState, useEffect } from 'react';
import { useHashRoute, matchRoute } from './hooks/use-hash-route';
import { fetchAgents, fetchWorkflows } from './api/client';
import type { Agent, Workflow } from './types';
import { THEMES, loadThemeId, saveThemeId, applyTheme } from './themes';
import { loadModelOverride, saveModelOverride, type ModelOverride } from './model-catalog';
import { AUTO_ID } from './components/agent-picker';
import SettingsButton from './components/settings-button';
import SettingsModal from './components/settings-modal';
import ChatView from './views/chat-view';
import AdminLayout from './components/admin/admin-layout';
import AgentListPage from './components/agents/agent-list-page';
import AgentFormPage from './components/agents/agent-form-page';
import ToolListPage from './components/tools/tool-list-page';
import ToolFormPage from './components/tools/tool-form-page';
import SkillListPage from './components/skills/skill-list-page';
import SkillFormPage from './components/skills/skill-form-page';
import WorkflowListPage from './components/workflows/workflow-list-page';
import WorkflowFormPage from './components/workflows/workflow-form-page';
import MetricsPage from './components/metrics/metrics-page';

export default function App() {
  const { path, navigate } = useHashRoute();
  const [themeId, setThemeId] = useState(loadThemeId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modelOverride, setModelOverride] = useState<ModelOverride>(loadModelOverride);
  const [selectedAgentId, setSelectedAgentId] = useState(AUTO_ID);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);

  useEffect(() => { applyTheme(THEMES[themeId]); }, [themeId]);

  useEffect(() => {
    Promise.all([
      fetchAgents().catch(() => [] as Agent[]),
      fetchWorkflows().catch(() => [] as Workflow[]),
    ]).then(([a, w]) => { setAgents(a); setWorkflows(w); });
  }, []);

  function handleThemeChange(id: string) { setThemeId(id); saveThemeId(id); }
  function handleModelChange(override: ModelOverride) { setModelOverride(override); saveModelOverride(override); }

  const isAdmin = path.startsWith('/admin');

  function renderAdminContent() {
    const agentEdit = matchRoute(path, '/admin/agents/:id');
    if (matchRoute(path, '/admin/agents/new').match) return <AgentFormPage navigate={navigate} />;
    if (agentEdit.match) return <AgentFormPage id={agentEdit.params.id} navigate={navigate} />;
    if (path.startsWith('/admin/agents')) return <AgentListPage navigate={navigate} />;

    const toolEdit = matchRoute(path, '/admin/tools/:id');
    if (matchRoute(path, '/admin/tools/new').match) return <ToolFormPage navigate={navigate} />;
    if (toolEdit.match) return <ToolFormPage id={toolEdit.params.id} navigate={navigate} />;
    if (path.startsWith('/admin/tools')) return <ToolListPage navigate={navigate} />;

    const skillEdit = matchRoute(path, '/admin/skills/:id');
    if (matchRoute(path, '/admin/skills/new').match) return <SkillFormPage navigate={navigate} />;
    if (skillEdit.match) return <SkillFormPage id={skillEdit.params.id} navigate={navigate} />;
    if (path.startsWith('/admin/skills')) return <SkillListPage navigate={navigate} />;

    const workflowEdit = matchRoute(path, '/admin/workflows/:id');
    if (matchRoute(path, '/admin/workflows/new').match) return <WorkflowFormPage navigate={navigate} />;
    if (workflowEdit.match) return <WorkflowFormPage id={workflowEdit.params.id} navigate={navigate} />;
    if (path.startsWith('/admin/workflows')) return <WorkflowListPage navigate={navigate} />;

    if (path.startsWith('/admin/metrics')) return <MetricsPage />;

    return <AgentListPage navigate={navigate} />;
  }

  return (
    <div className="flex flex-col h-dvh bg-bg-primary text-text-primary">
      <header className="flex items-center justify-between px-4 sm:px-8 py-4 sm:py-5 border-b border-border">
        <h1 className="font-pixel font-bold text-sm tracking-wider uppercase">Dispatch</h1>
        <div className="flex items-center gap-4">
          <div className="flex border border-border">
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`px-3 py-1 text-xs uppercase tracking-wider font-medium ${
                !isAdmin ? 'bg-accent/20 text-accent border-r border-accent/50' : 'text-text-muted border-r border-border hover:text-text-secondary'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/agents')}
              className={`px-3 py-1 text-xs uppercase tracking-wider font-medium ${
                isAdmin ? 'bg-accent/20 text-accent' : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              Admin
            </button>
          </div>
          <SettingsButton
            onOpen={() => setSettingsOpen(true)}
            selectedId={selectedAgentId}
            agents={agents}
            workflows={workflows}
            themeId={themeId}
            modelOverride={modelOverride}
          />
        </div>
      </header>

      {isAdmin ? (
        <AdminLayout currentPath={path} navigate={navigate}>
          {renderAdminContent()}
        </AdminLayout>
      ) : (
        <ChatView
          themeId={themeId}
          modelOverride={modelOverride}
          onModelChange={handleModelChange}
          agents={agents}
          workflows={workflows}
          selectedId={selectedAgentId}
          onAgentChange={setSelectedAgentId}
        />
      )}

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        themeId={themeId}
        onThemeChange={handleThemeChange}
        agents={agents}
        workflows={workflows}
        selectedId={selectedAgentId}
        onAgentChange={setSelectedAgentId}
        agentsLoading={false}
        modelOverride={modelOverride}
        onModelChange={handleModelChange}
      />
    </div>
  );
}
