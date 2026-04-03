import { useResourceList } from '../../hooks/use-resource-list';
import { agentClient } from '../../api/admin-client';
import type { AdminAgent } from '../../admin-types';
import ResourceList from '../shared/resource-list';
import StatusBadge from '../shared/status-badge';

type AgentListPageProps = {
  navigate: (to: string) => void;
};

const COLUMNS = [
  {
    key: 'name',
    label: 'Name',
    render: (agent: AdminAgent) => (
      <div className="min-w-0">
        <div className="text-sm font-medium text-text-primary truncate">{agent.name}</div>
        <div className="text-xs text-text-muted mt-0.5 wrap-break-word whitespace-normal">{agent.description}</div>
      </div>
    ),
  },
  {
    key: 'status',
    label: 'Status',
    render: (agent: AdminAgent) => <StatusBadge status={agent.status} />,
  },
  {
    key: 'model',
    label: 'Model',
    render: (agent: AdminAgent) => (
      <span className="text-xs text-text-muted truncate">{agent.providerId} / {agent.model}</span>
    ),
  },
];

export default function AgentListPage({ navigate }: AgentListPageProps) {
  const list = useResourceList(agentClient.list);

  return (
    <ResourceList
      items={list.items}
      loading={list.loading}
      error={list.error}
      columns={COLUMNS}
      statusFilter={list.statusFilter}
      onStatusFilterChange={list.setStatusFilter}
      searchQuery={list.searchQuery}
      onSearchChange={list.setSearchQuery}
      onEdit={(id) => navigate(`/admin/agents/${id}`)}
      onNew={() => navigate('/admin/agents/new')}
      resourceLabel="Agents"
    />
  );
}
