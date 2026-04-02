# Harness Engineering

> **Status:** Future — not yet implemented

Move deterministic operations (math, date arithmetic, regex, data transformation) out of LLM reasoning and into executable code. Aligned with the [Agent Skills](https://agentskills.io) open standard, where skills bundle `scripts/` alongside instructions.

---

## Problem

Agents like `math-agent` rely entirely on the LLM to solve problems it handles unreliably — arithmetic, date math, regex construction, unit conversion. A `calculatorTool` exists at `src/tools/calculator.ts` but is disconnected from the DB-driven agent pipeline. No agent can use it.

More broadly, the platform treats skills as prompt-only (markdown instructions injected into the system prompt). The Agent Skills standard defines skills as directories that can include executable `scripts/`, `references/`, and `assets/`. Our skill system doesn't support this yet.

## Design Principles

1. **Code over reasoning**: When an operation has a deterministic answer, the agent should call code rather than reason through it.
2. **Skills standard alignment**: Harnesses are scripts bundled inside skills, following the Agent Skills `scripts/` convention. Not a separate system.
3. **Two tiers**: Platform-level builtins (always available, universal) and skill-level scripts (domain-specific, bundled with the skill).
4. **Progressive disclosure**: Script existence is surfaced at activation time. Scripts are loaded/executed on demand, not eagerly.

---

## Architecture

### Tier 1: Platform Builtins (Universal Harnesses)

Pre-built, validated tools that any agent can use. Registered as `type: 'builtin'` in the DB, executed in-process via the existing `builtin-tools.ts` handler map.

These are the platform's built-in "standard library" — common operations that don't belong to any specific skill domain.

**Catalog:**

| Builtin ID | Purpose | Why LLMs fail at it |
|-----------|---------|-------------------|
| `calculator` | Arithmetic, algebra | Multi-digit multiplication, floating point |
| `date_calculator` | Date arithmetic, business days | "90 days from March 15" |
| `regex_match` | Pattern matching, extraction | Hallucinated regex syntax |
| `unit_converter` | Measurement conversion | Wrong conversion factors |

**Integration path**: The `calculatorTool` already exists at `src/tools/calculator.ts` and implements the `Tool` interface. The bridge is a harness registry (`src/tools/harness-registry.ts`) that maps these code-level tools into `BUILTIN_HANDLERS` entries in `src/execution/builtin-tools.ts`. Once registered, they're seeded as DB tool definitions and linked to agents via `agentToolRefs` — same as any other builtin tool.

```
src/tools/calculator.ts          ─┐
src/tools/date-calculator.ts      │  Tool implementations
src/tools/regex-match.ts          │
src/tools/unit-converter.ts      ─┘
         │
         ▼
src/tools/harness-registry.ts    ─── maps Tool → BuiltinHandler
         │
         ▼
src/execution/builtin-tools.ts   ─── merged into BUILTIN_HANDLERS
         │
         ▼
DB: tool_definitions (type: 'builtin', config: { builtinId: 'calculator' })
         │
         ▼
DB: agent_tool_refs              ─── linked to specific agents
```

### Tier 2: Skill Scripts (Domain Harnesses)

Scripts bundled inside skills following the Agent Skills `scripts/` convention. Domain-specific, authored per-skill.

Example: a `civil-engineering` skill might include `scripts/hydraulic-calc.py` that computes pipe flow rates using the Hazen-Williams equation — something no LLM should attempt numerically.

```
civil-engineering/
├── SKILL.md          # Instructions referencing the script
├── scripts/
│   ├── hydraulic-calc.py
│   └── setback-check.ts
└── references/
    └── ibc-2021-tables.md
```

**This requires a code execution sandbox** — the agent needs to run arbitrary scripts from skill directories. The sandbox spec already exists in `specs/agent-platform.md` Phase 14. Skill scripts are a primary consumer of that sandbox.

The skill's `SKILL.md` instructions tell the agent when to use the script:

```markdown
## Hydraulic Calculations

For pipe flow calculations, ALWAYS run `scripts/hydraulic-calc.py` instead of
computing manually. Pass parameters as CLI arguments:

    python scripts/hydraulic-calc.py --diameter 12 --length 500 --slope 0.02

The script outputs flow rate (GPM) and velocity (ft/s).
```

### How the Two Tiers Relate

| Aspect | Platform Builtins | Skill Scripts |
|--------|------------------|---------------|
| Scope | Universal — any agent | Domain-specific — per skill |
| Authoring | Platform team | Skill authors |
| Execution | In-process (`builtin-tools.ts`) | Sandbox (Docker/code_execute) |
| Discovery | Always in tool registry | Surfaced at skill activation |
| Examples | calculator, date math | hydraulic calcs, legal citation checker |
| Requires sandbox | No | Yes |

Platform builtins cover common operations. Skill scripts cover everything else. An agent doing civil engineering calculations uses the platform `calculator` for basic arithmetic AND the skill's `hydraulic-calc.py` for domain formulas.

---

## Skill System Alignment with Agent Skills Standard

The current skill system stores skills as DB rows with `instructions` (text) and `resources` (JSONB array of `{ name, content, contentType }`). The Agent Skills standard defines skills as directories with `SKILL.md` + optional subdirectories.

### Current Gap

| Standard | Current Implementation |
|----------|----------------------|
| `SKILL.md` with frontmatter | `instructions` text column |
| `scripts/` directory | Not supported |
| `references/` directory | Partially — `resources` JSONB stores inline content |
| `assets/` directory | Not supported |
| Progressive disclosure (catalog → instructions → resources) | All-or-nothing injection via prompt composer |
| `allowed-tools` field | Not supported |
| File-system based discovery | DB-only discovery |

### Migration Path

The full migration is a broader effort. For harness engineering, the critical additions are:

1. **Script storage**: Skills need a way to bundle executable scripts. Options:
   - **Filesystem-backed skills**: Store skills as directories on disk (matches the standard exactly). DB stores metadata + path to the directory.
   - **DB-backed with script support**: Extend the `resources` JSONB to support `{ name, content, contentType: 'application/javascript', executable: true }`. Scripts stored inline, extracted to sandbox at execution time.
   - **Hybrid**: DB stores metadata, object storage (S3/local) stores skill directories.

2. **Script execution at runtime**: When a skill is activated and its instructions reference a script, the agent needs to:
   - Know the script exists (listed in activation response, per the standard's structured wrapping pattern)
   - Have a `code_execute` tool available (from the sandbox system)
   - Be instructed to run the script rather than reason through the problem

3. **`allowed-tools` support**: Skills should declare which tools they need (e.g., `Bash code_execute calculator`), and the runtime should provision those tools when the skill is activated.

---

## Prompt Augmentation

When an agent has harness tools (either platform builtins or skill scripts), it needs instructions to prefer the tool over reasoning. Without this, LLMs default to "showing work" because their training distribution rewards step-by-step reasoning.

### Dynamic Augmentation at Execution Time

Augmentation happens in the prompt composer (see `specs/future/prompt-composer.md`), not baked into stored prompts. When the composed prompt is built:

1. Identify which tools in the registry are harness tools (tagged via the harness registry)
2. Identify which activated skills have `scripts/` directories
3. Append a section to the system prompt:

```
## Deterministic Tools

You have access to computational tools. ALWAYS use these instead of computing
results yourself — they are faster and more accurate than mental calculation:

- **calculator**: Use for ALL arithmetic and numerical calculations.
- **date_calculator**: Use for ALL date arithmetic (days between dates, day of week, etc.).
```

Each harness tool carries a `promptHint` — a one-line instruction specific to that tool. The augmenter collects hints for all harness tools in the registry and formats them into the prompt section.

For skill scripts, the skill's own `SKILL.md` instructions handle this (the skill author writes "run `scripts/foo.py` instead of computing manually").

---

## Harness Recommender

An LLM-based analyzer that examines an agent or skill definition and recommends which operations should be offloaded to harnesses.

### How It Works

1. Load the agent definition (name, description, system prompt, capabilities, existing tools)
2. Load the harness catalog (all platform builtins + their descriptions)
3. Ask an LLM to analyze the agent and identify operations that should be deterministic
4. Return typed recommendations with confidence and reasoning

### Recommendation Types

- **Link existing builtin**: "This agent does arithmetic — link the `calculator` tool"
- **Create a new skill script**: "This agent computes loan amortization — create a `scripts/amortization.py` harness"
- **Upgrade an existing skill**: "This skill's instructions describe a regex-heavy workflow — add `scripts/extract-patterns.ts`"

### Interface

```typescript
interface HarnessRecommendation {
  type: 'link_builtin' | 'create_script' | 'upgrade_skill';
  target: string;              // builtinId or suggested script path
  reasoning: string;
  confidence: 'high' | 'medium' | 'low';
  suggestedPromptHint: string; // instruction to add to the prompt
}

interface RecommenderOutput {
  recommendations: HarnessRecommendation[];
  summary: string;
}
```

### Surfaces

- **API endpoint**: `POST /api/v1/agents/:id/recommend-harnesses` — returns recommendations for an agent
- **API endpoint**: `POST /api/v1/skills/:id/recommend-harnesses` — returns recommendations for a skill
- **CLI script**: `bun run recommend-harnesses` — bulk analysis of all active agents, prints report
- **Skill authoring flow**: When a skill is created/updated, optionally run the recommender and suggest harness scripts

---

## Implementation Phases

### Phase 1: Platform Builtins

Wire up the existing `calculatorTool` and build additional platform builtins.

**New files:**
- `src/tools/harness-registry.ts` — catalog mapping Tool → BuiltinHandler with promptHints
- `src/tools/date-calculator.ts` — date arithmetic tool
- `src/tools/regex-match.ts` — pattern matching tool
- `src/tools/unit-converter.ts` — measurement conversion tool

**Modified files:**
- `src/execution/builtin-tools.ts` — merge harness handlers into BUILTIN_HANDLERS
- `src/db/seed.ts` — seed builtin harness tools, link calculator to math-agent, update math-agent prompt

**Depends on:** Nothing (can ship independently)

### Phase 2: Prompt Augmentation

Dynamic injection of "use the tool" instructions at execution time.

**New files:**
- `src/execution/harness-prompt-augmenter.ts` — pure function: `augmentWithHarnessHints(prompt, registry) → string`

**Modified files:**
- `src/execution/executor.ts` — call augmenter before passing systemPrompt to agent loop

**Depends on:** Phase 1 (needs harness registry with promptHints)

### Phase 3: Harness Recommender

LLM-based analysis of agents and skills.

**New files:**
- `src/tools/harness-recommender.ts` — analyzer using Provider interface
- `src/api/routes/harness.ts` — API endpoints for recommendations
- `src/tools/recommend-harnesses-cli.ts` — CLI bulk analysis

**Modified files:**
- `src/api/server.ts` — mount harness routes

**Depends on:** Phase 1 (needs harness catalog to recommend from)

### Phase 4: Skill Script Support

Extend the skill system to support executable scripts, aligned with Agent Skills standard.

**New/modified:**
- Skill schema changes to support script storage
- Sandbox integration (depends on `specs/agent-platform.md` Phase 14)
- Skill activation response includes script listing (per standard's structured wrapping)
- `allowed-tools` field support in skill definitions

**Depends on:** Code execution sandbox (Phase 14 of agent-platform spec), prompt composer (specs/future/prompt-composer.md)

### Phase 5: Skill Standard Full Alignment

Broader alignment with Agent Skills standard beyond just scripts.

- Filesystem-backed skill discovery (`.agents/skills/` convention)
- `SKILL.md` frontmatter parsing
- Progressive disclosure (catalog → instructions → resources)
- Cross-client interoperability

**Depends on:** Phase 4

---

## Key Files Reference

| File | Role |
|------|------|
| `src/tools/calculator.ts` | Existing calculator tool (orphaned, needs wiring) |
| `src/tools/types.ts` | Tool interface |
| `src/tools/registry.ts` | ToolRegistry class |
| `src/execution/builtin-tools.ts` | Builtin handler map (integration point) |
| `src/execution/tool-loader.ts` | DB → registry pipeline (no changes needed) |
| `src/execution/executor.ts` | Agent execution entry (augmentation integration point) |
| `src/db/seed.ts` | Demo data (needs harness tool seeding) |
| `specs/agent-platform.md` Phase 14 | Code execution sandbox spec |
| `specs/future/prompt-composer.md` | Skill injection into system prompts |
