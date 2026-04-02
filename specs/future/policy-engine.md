# Policy Engine

> **Status:** Future — not yet implemented

Permission evaluation for tool execution and data classification enforcement. A simple, pluggable policy layer that checks user permissions against agent and tool requirements before allowing execution. Designed to be swapped for OPA, Cedar, or a custom RBAC system later without changing callers.

---

### Phase 8: Policy Engine

**File: `src/runtime/policy/types.ts`**

```typescript
type Permission = string;  // e.g. 'data:read', 'data:write', 'agent:execute'

type DataClassification = 'public' | 'internal' | 'confidential' | 'restricted';

const DATA_CLASSIFICATION_HIERARCHY: Record<DataClassification, number> = {
  public: 0,
  internal: 1,
  confidential: 2,
  restricted: 3,
};

interface PolicyEvaluation {
  allowed: boolean;
  reason?: string;
  missingPermissions?: Permission[];
}

interface PolicyContext {
  tenantId: string;
  userId: string;
  userPermissions: Permission[];
  agentId: string;
  agentRequiredPermissions: Permission[];
  toolName?: string;
  toolRequiredPermissions?: Permission[];
  dataClassification: DataClassification;
}
```

**File: `src/runtime/policy/policy-engine.ts`**

```typescript
function evaluatePolicy(context: PolicyContext): PolicyEvaluation;
```

Implementation:

1. Collect all required permissions: agent's `requiredPermissions` + tool's `requiredPermissions` (if a tool is being called).
2. Check that the user has every required permission. If any are missing, return `{ allowed: false, reason: 'Missing permissions: ...', missingPermissions: [...] }`.
3. Check data classification: the user's maximum allowed classification must be >= the agent's data classification (use the hierarchy map).
4. If all checks pass, return `{ allowed: true }`.

This is intentionally simple. The interface is designed so you can swap in OPA, Cedar, or a custom RBAC system later without changing callers.

**Integration**: Update `tool-executor.ts` to call `evaluatePolicy` before executing any tool. On denial, return the `PolicyEvaluation` as a tool result string (not an exception) so the agent can reason about it.
