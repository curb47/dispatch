import { useResourceList } from '../../hooks/use-resource-list';
import { skillClient } from '../../api/admin-client';
import type { AdminSkill } from '../../admin-types';
import ResourceList from '../shared/resource-list';
import StatusBadge from '../shared/status-badge';

type SkillListPageProps = {
  navigate: (to: string) => void;
};

const COLUMNS = [
  {
    key: 'name',
    label: 'Name',
    render: (skill: AdminSkill) => (
      <div className="min-w-[200px]">
        <div className="text-sm font-medium text-text-primary">{skill.name}</div>
        <div className="text-xs text-text-muted mt-0.5 truncate max-w-[300px]">{skill.description}</div>
      </div>
    ),
  },
  {
    key: 'tags',
    label: 'Tags',
    render: (skill: AdminSkill) => (
      <div className="flex flex-wrap gap-1">
        {(skill.tags ?? []).map((tag) => (
          <span key={tag} className="text-[10px] text-text-muted border border-border-subtle px-1.5 py-0.5">{tag}</span>
        ))}
      </div>
    ),
  },
  {
    key: 'status',
    label: 'Status',
    render: (skill: AdminSkill) => <StatusBadge status={skill.status} />,
  },
];

export default function SkillListPage({ navigate }: SkillListPageProps) {
  const list = useResourceList(skillClient.list);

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
      onEdit={(id) => navigate(`/admin/skills/${id}`)}
      onNew={() => navigate('/admin/skills/new')}
      resourceLabel="Skills"
    />
  );
}
