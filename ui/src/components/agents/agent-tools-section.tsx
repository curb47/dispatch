import { useState, useEffect } from 'react';
import FormSection from '../shared/form-section';
import MultiSelectPills from '../shared/multi-select-pills';
import { toolClient } from '../../api/admin-client';

type AgentToolsSectionProps = {
  selectedIds: string[];
  onFieldChange: (field: string, value: unknown) => void;
};

export default function AgentToolsSection({ selectedIds, onFieldChange }: AgentToolsSectionProps) {
  const [tools, setTools] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    toolClient.list({ status: 'active' })
      .then((items) => setTools(items.map((t) => ({ id: t.id, name: t.name }))))
      .catch(() => setTools([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <FormSection title="Tools">
      <MultiSelectPills
        options={tools}
        selected={selectedIds}
        onChange={(ids) => onFieldChange('toolIds', ids)}
        loading={loading}
      />
    </FormSection>
  );
}
