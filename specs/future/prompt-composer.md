# Prompt Composer

> **Status:** Future — not yet implemented

Runtime skill injection that composes the final system prompt from an agent's base definition plus all referenced skills at execution time. Skills are injected deterministically in priority order and treated as authoritative instructions, not optional context.

---

### Phase 6: Prompt Composer

This is the bridge between agent definitions, skills, and the agentic loop. At execution time, the prompt composer builds the final system prompt by combining the agent's base prompt with all of its referenced skills.

**File: `src/runtime/execution/prompt-composer.ts`**

```typescript
interface PromptComposer {
  compose(agentDefinition: AgentDefinition, skills: SkillDefinition[]): string;
}
```

Implementation:

```typescript
function composeSystemPrompt(
  agentDefinition: AgentDefinition,
  skills: SkillDefinition[],
): string {
  const sections: string[] = [];

  // 1. Agent's base system prompt — always first
  sections.push(agentDefinition.systemPrompt);

  // 2. Skills — injected in priority order (lower priority number = earlier)
  if (skills.length > 0) {
    sections.push('\n---\n\n## Skills & Domain Knowledge\n');
    sections.push(
      'The following skills provide domain-specific knowledge and procedures. ' +
      'You MUST apply this knowledge when it is relevant to the task.\n'
    );

    for (const skill of skills) {
      sections.push(`### Skill: ${skill.name}\n`);
      sections.push(skill.instructions);

      // Append any bundled resources
      for (const resource of skill.resources) {
        sections.push(`\n#### Reference: ${resource.name}\n`);
        sections.push(resource.content);
      }

      sections.push(''); // blank line separator
    }
  }

  return sections.join('\n');
}
```

Key design decisions:

- **Skills are injected, not optional.** The phrasing "You MUST apply this knowledge" is intentional. Unlike Anthropic's dynamic discovery where the LLM can ignore a skill, these instructions are part of the system prompt and treated the same as the agent's core instructions.
- **Priority ordering matters.** Skills with lower priority numbers appear earlier in the prompt and are more prominent in the context window. If context gets tight, the compactor (Phase 12) can truncate lower-priority skill resources while preserving high-priority ones.
- **Resources are inlined.** For v1, skill resources are appended directly into the system prompt as text. This is simple and works well for reference data like design criteria documents, code templates, or ruleset definitions. For very large resources (100k+ tokens), a future enhancement would be to load them into a retrieval tool instead of the system prompt.

**Integration with the durable executor**: Update `DurableExecutor.start` (Phase 7) to use the prompt composer:

```typescript
// In DurableExecutor.start:
// 1. Load agent definition
const agentDef = await agentRegistry.get(agentDefinitionId);
// 2. Load referenced skills (already ordered by priority)
const skills = await skillRegistry.getForAgent(agentDefinitionId);
// 3. Compose the final system prompt
const systemPrompt = composeSystemPrompt(agentDef, skills);
// 4. Pass to runAgentLoop with the composed prompt
```

**Example**: A compliance-checking agent with two skills:

```
Base system prompt:
  "You are a compliance checking agent for construction projects.
   Review drawings against applicable design criteria and building codes.
   For each violation found, specify the rule, the element, and the remediation."

Skill 1 (priority 0): "Santa Cruz County 2024 Design Criteria"
  instructions: "When checking projects in Santa Cruz County, apply these criteria:
    - Minimum setback: 20ft from property line for residential...
    - Maximum lot coverage: 40% for R-1 zoning...
    [full design criteria document]"

Skill 2 (priority 1): "California Residential Building Code 2024"
  instructions: "Apply Title 24 requirements for all residential projects:
    - Energy compliance: must meet CEC standards...
    [full code reference]"
```

The composed prompt gives the agent its behavioral instructions (what to do) PLUS the domain knowledge (how to do it) in a single, deterministic system prompt. The agent can't ignore the skills — they're as authoritative as the base prompt.
