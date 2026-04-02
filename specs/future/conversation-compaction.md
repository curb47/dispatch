# Conversation Compaction

> **Status:** Future — not yet implemented

Pluggable compaction strategies to manage context window growth during long-running agent executions. Supports native provider compaction (e.g., OpenAI's `/responses/compact`) as the preferred path and LLM-based structured compaction as a fallback, preserving tool results, decisions, and accumulated state verbatim.

---

### Phase 12: Conversation Compaction

Compaction replaces the traditional summarization approach. Instead of asking an LLM to summarize the conversation (which loses structure and specificity), compaction generates a **compressed representation** of the conversation history that replaces the original messages. This avoids the quadratic inference cost that grows as conversations get longer — self-attention scales with O(n²) of input tokens.

**Compaction is pluggable** — the platform supports two strategies:

1. **Native provider compaction** (preferred): Delegates to the provider's built-in compaction endpoint when available. OpenAI's `/responses/compact` returns opaque items (including `type=compaction` with `encrypted_content`) that preserve the model's latent understanding at the representation level — far more effective than text-based compaction. Gemini supports auto-compaction via interaction IDs in stateful mode.

2. **LLM-based compaction** (fallback): When the provider doesn't support native compaction (e.g. Anthropic currently), the platform queries the same model with a structured compaction prompt. The output is a dense, structured text summary that replaces the original messages.

**File: `src/runtime/execution/compaction/types.ts`**

```typescript
interface CompactionStrategy {
  readonly type: 'native' | 'llm';

  /**
   * Returns true when the conversation should be compacted.
   * Trigger: estimated tokens exceed a configurable threshold
   * (default: 60% of the model's context window).
   */
  shouldCompact(messages: Message[], contextWindowTokens: number): boolean;

  /**
   * Compact the conversation into a smaller representation.
   * Returns a new message array that replaces the original.
   */
  compact(params: CompactionParams): Promise<CompactedConversation>;
}

interface CompactionParams {
  messages: Message[];
  systemPrompt: string;
  provider: LLMProvider;
  model: string;
  preserveLastN: number;       // number of message pairs to keep uncompacted (default: 3)
}
```

**File: `src/runtime/execution/compaction/native-strategy.ts`**

```typescript
/**
 * Delegates compaction to the provider's native endpoint when supported.
 * Falls back to LLM-based compaction if the provider returns null.
 */
export class NativeCompactionStrategy implements CompactionStrategy {
  readonly type = 'native';
  private fallback: LLMCompactionStrategy;

  constructor() {
    this.fallback = new LLMCompactionStrategy();
  }

  shouldCompact(messages: Message[], contextWindowTokens: number): boolean {
    return estimateTokenCount(messages) > contextWindowTokens * 0.6;
  }

  async compact(params: CompactionParams): Promise<CompactedConversation> {
    // Try native compaction first (OpenAI /responses/compact, etc.)
    if (params.provider.compact) {
      const result = await params.provider.compact({
        messages: params.messages,
        model: params.model,
        systemPrompt: params.systemPrompt,
      });
      if (result) return result;
    }

    // Fall back to LLM-based compaction
    return this.fallback.compact(params);
  }
}
```

**File: `src/runtime/execution/compaction/llm-strategy.ts`**

```typescript
const COMPACTION_PROMPT = `You are compacting a conversation for an AI agent that will continue
working after this compaction. Your output replaces the original conversation history.

## Rules
- Preserve ALL tool call results verbatim — these are structured data the agent needs.
- Preserve ALL decisions made and the reasoning behind them.
- Preserve ALL accumulated state: file paths, IDs, intermediate results, variables.
- Preserve the current objective and what work remains.
- Preserve any errors encountered and how they were handled.
- Do NOT paraphrase tool results — include them as-is in a structured format.
- Do NOT editorialize or add interpretation — just compress.

## Output Format
Produce a dense, structured document with these sections:

### Objective
[What the agent is trying to accomplish]

### Completed Work
[List of actions taken, tool calls made, and their results]

### Current State
[All accumulated data, variables, file paths, intermediate results]

### Decisions Made
[Key decisions and reasoning]

### Remaining Work
[What still needs to be done]

### Errors & Recovery
[Any errors encountered and how they were handled]

Compact the following conversation:`;

export class LLMCompactionStrategy implements CompactionStrategy {
  readonly type = 'llm';

  shouldCompact(messages: Message[], contextWindowTokens: number): boolean {
    return estimateTokenCount(messages) > contextWindowTokens * 0.6;
  }

  async compact(params: CompactionParams): Promise<CompactedConversation> {
    const { messages, systemPrompt, provider, model, preserveLastN } = params;

    // Split: everything before the last N pairs gets compacted
    const splitIndex = Math.max(0, messages.length - preserveLastN * 2);
    const toCompact = messages.slice(0, splitIndex);
    const toPreserve = messages.slice(splitIndex);

    if (toCompact.length === 0) return { messages, tokenCount: estimateTokenCount(messages) };

    // Use the same provider/model as the agent — the compacted representation
    // should be optimized for the model that will read it.
    const result = await provider.complete({
      model,
      system: COMPACTION_PROMPT,
      messages: [
        {
          role: 'user',
          content: `## Original System Prompt (for context)\n${systemPrompt}\n\n## Conversation to Compact\n${serializeMessages(toCompact)}`,
        },
      ],
      maxTokens: 8192,
    });

    const compactedText = extractTextContent(result.content);

    const compactedMessages: Message[] = [
      { role: 'user', content: `[Compacted conversation history]\n\n${compactedText}` },
      { role: 'assistant', content: 'Understood. I have the compacted context. Continuing.' },
      ...toPreserve,
    ];

    return { messages: compactedMessages, tokenCount: estimateTokenCount(compactedMessages) };
  }
}
```

**File: `src/runtime/execution/compaction/index.ts`**

```typescript
/**
 * Factory: returns the best available compaction strategy.
 * Always prefers native compaction with LLM fallback.
 */
export function createCompactionStrategy(): CompactionStrategy {
  return new NativeCompactionStrategy();
}
```

**Integration into the agent loop**: After each iteration, check `shouldCompact`. If true, compact the messages array in-place before the next iteration. The checkpoint always stores the current (possibly compacted) messages, so resume-from-checkpoint works transparently.

```typescript
// In runAgentLoop, after each iteration:
const compactionStrategy = createCompactionStrategy();

if (compactionStrategy.shouldCompact(messages, contextWindowTokens)) {
  const beforeTokens = estimateTokenCount(messages);
  const compacted = await compactionStrategy.compact({
    messages,
    systemPrompt: config.systemPrompt,
    provider: config.provider,
    model: config.model,
    preserveLastN: 3, // keep last 3 message pairs uncompacted
  });
  messages.length = 0;
  messages.push(...compacted.messages);

  // Emit a compaction event so the API layer can notify the client.
  // Note: after compaction, prompt cache prefix changes (unavoidable).
  // From this point forward, maintain prefix stability for new cache.
  yield { type: 'compaction', beforeTokens, afterTokens: compacted.tokenCount };
}
```

**Key differences from summarization:**

| Summarization | Compaction |
|---|---|
| Paraphrases content | Preserves structure and data verbatim |
| Loses tool results | Keeps tool results intact |
| Generic "what happened" | Structured sections optimized for agent continuation |
| One-size-fits-all prompt | Uses agent's own provider/model for consistency |
| Can lose critical details | Explicitly preserves state, decisions, and errors |
| Text-only representation | Native: preserves opaque model state (encrypted_content) |
