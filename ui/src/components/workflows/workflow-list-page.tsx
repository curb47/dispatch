import { useResourceList } from '../../hooks/use-resource-list';
import { workflowClient } from '../../api/admin-client';
import type { AdminWorkflow } from '../../admin-types';
import ResourceList from '../shared/resource-list';
import StatusBadge from '../shared/status-badge';

type WorkflowListPageProps = {
  navigate: (to: string) => void;
};

const COLUMNS = [
  {
    key: 'name',
    label: 'Name',
    render: (wf: AdminWorkflow) => (
      <div className="min-w-[200px]">
        <div className="text-sm font-medium text-text-primary">{wf.name}</div>
        <div className="text-xs text-text-muted mt-0.5 truncate max-w-[300px]">{wf.description}</div>
      </div>
    ),
  },
  {
    key: 'steps',
    label: 'Steps',
    render: (wf: AdminWorkflow) => (
      <span className="text-xs text-text-muted">{(wf.steps ?? []).length} steps</span>
    ),
  },
  {
    key: 'trigger',
    label: 'Trigger',
    render: (wf: AdminWorkflow) => (
      <span className="font-pixel text-[8px] uppercase tracking-wider text-text-muted">
        {(wf.trigger as Record<string, unknown>)?.type as string ?? 'manual'}
      </span>
    ),
  },
  {
    key: 'status',
    label: 'Status',
    render: (wf: AdminWorkflow) => <StatusBadge status={wf.status} />,
  },
];

export default function WorkflowListPage({ navigate }: WorkflowListPageProps) {
  const list = useResourceList(workflowClient.list);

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
      onEdit={(id) => navigate(`/admin/workflows/${id}`)}
      onNew={() => navigate('/admin/workflows/new')}
      resourceLabel="Workflows"
    />
  );
}
