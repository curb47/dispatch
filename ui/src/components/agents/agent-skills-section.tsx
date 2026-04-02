import { useState, useEffect } from 'react';
import FormSection from '../shared/form-section';
import MultiSelectPills from '../shared/multi-select-pills';
import { skillClient } from '../../api/admin-client';

type AgentSkillsSectionProps = {
  selectedIds: string[];
  onFieldChange: (field: string, value: unknown) => void;
};

export default function AgentSkillsSection({ selectedIds, onFieldChange }: AgentSkillsSectionProps) {
  const [skills, setSkills] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    skillClient.list({ status: 'active' })
      .then((items) => setSkills(items.map((s) => ({ id: s.id, name: s.name }))))
      .catch(() => setSkills([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <FormSection title="Skills">
      <MultiSelectPills
        options={skills}
        selected={selectedIds}
        onChange={(ids) => onFieldChange('skillIds', ids)}
        loading={loading}
      />
    </FormSection>
  );
}
