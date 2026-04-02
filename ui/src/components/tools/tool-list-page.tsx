import { useResourceList } from '../../hooks/use-resource-list';
import { toolClient } from '../../api/admin-client';
import type { AdminTool } from '../../admin-types';
import ResourceList from '../shared/resource-list';
import StatusBadge from '../shared/status-badge';

type ToolListPageProps = {
  navigate: (to: string) => void;
};

const COLUMNS = [
  {
    key: 'name',
    label: 'Name',
    render: (tool: AdminTool) => (
      <div className="min-w-[200px]">
        <div className="text-sm font-medium text-text-primary">{tool.name}</div>
        <div className="text-xs text-text-muted mt-0.5 truncate max-w-[300px]">{tool.description}</div>
      </div>
    ),
  },
  {
    key: 'type',
    label: 'Type',
    render: (tool: AdminTool) => (
      <span className="font-pixel text-[8px] uppercase tracking-wider text-text-muted">{tool.type}</span>
    ),
  },
  {
    key: 'status',
    label: 'Status',
    render: (tool: AdminTool) => <StatusBadge status={tool.status} />,
  },
];

export default function ToolListPage({ navigate }: ToolListPageProps) {
  const list = useResourceList(toolClient.list);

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
      onEdit={(id) => navigate(`/admin/tools/${id}`)}
      onNew={() => navigate('/admin/tools/new')}
      resourceLabel="Tools"
    />
  );
}
