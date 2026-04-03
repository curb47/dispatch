/**
 * Streaming agent loop.
 *
 * Async generator that uses provider.stream() for real-time text streaming,
 * executes tools between iterations, and yields AgentEvents throughout.
 *
 * Integrates token budget tracking with graceful "wrap up" degradation:
 * when the budget threshold is reached, the model gets one final turn
 * with instructions to conclude without tool calls.
 *
 * Returns a structured result with the stop reason indicating why
 * the loop terminated.
 */

import type { Provider, Message, ToolResult, ToolCall, CompletionParams } from '../providers/types';
import type { ToolRegistry } from '../tools/registry';
import type { AgentOptions } from '../agent';
import type { AgentEvent } from './agent-events';
import type { StopReason } from './stop-reasons';
import { TokenBudget } from './token-budget';

const DEFAULT_MAX_ITERATIONS = 10;

const WRAP_UP_INSTRUCTION =
  'You are approaching your token budget limit. Please provide a final, concise response summarizing your findings so far. Do not make any more tool calls.';

export async function* runAgentStream(
  input: string,
  provider: Provider,
  registry: ToolRegistry,
  history: Message[] = [],
  options: AgentOptions = {},
): AsyncGenerator<AgentEvent> {
  const maxIter = options.maxIterations ?? DEFAULT_MAX_ITERATIONS;
  const budget = new TokenBudget(options.maxTokenBudget ?? 0);
  const messages: Message[] = [];

  // Prepend system prompt if this is the first turn (no history yet)
  if (options.systemPrompt && history.length === 0) {
    messages.push({ role: 'user', content: options.systemPrompt });
    messages.push({ role: 'assistant', content: 'Understood. I will follow these instructions.' });
  }

  messages.push(...history);
  messages.push({ role: 'user', content: input });

  const toolDefs = registry.getDefinitions();

  for (let i = 0; i < maxIter; i++) {
    // Pre-turn budget check
    budget.checkBudget();

    const isWrappingUp = budget.shouldWrapUp();

    // Build streaming params — omit tools in wrap-up mode
    const params: CompletionParams = {
      messages: isWrappingUp
        ? [...messages, { role: 'user', content: WRAP_UP_INSTRUCTION }]
        : messages,
      tools: isWrappingUp ? undefined : (toolDefs.length > 0 ? toolDefs : undefined),
    };

    // Stream one LLM completion
    let accumulatedText = '';
    const toolCalls: ToolCall[] = [];

    for await (const event of provider.stream(params)) {
      if (event.type === 'text_delta' && event.content) {
        accumulatedText += event.content;
        yield { type: 'text_delta', text: event.content };
      }

      if (event.type === 'tool_call' && event.toolCall) {
        toolCalls.push(event.toolCall);
      }

      // Record usage from the provider's done event
      if (event.type === 'done' && event.usage) {
        budget.record(event.usage);
        yield {
          type: 'budget_update',
          inputTokens: budget.usage.inputTokens,
          outputTokens: budget.usage.outputTokens,
        };
      }
    }

    // No tool calls — we're done
    if (toolCalls.length === 0) {
      const finalText = accumulatedText || '(no response)';
      messages.push({ role: 'assistant', content: finalText });
      const stopReason: StopReason = isWrappingUp ? 'budget_wrap_up' : 'end_turn';
      yield { type: 'loop_complete', output: finalText, stopReason };
      return;
    }

    // Add assistant message with tool calls
    messages.push({
      role: 'assistant',
      content: accumulatedText,
      toolCalls,
    });

    // Execute tools and yield events
    const results: ToolResult[] = [];
    for (const tc of toolCalls) {
      yield { type: 'tool_call', id: tc.id, name: tc.name, arguments: tc.arguments };

      const tool = registry.get(tc.name);
      if (!tool) {
        const errorContent = `Error: unknown tool "${tc.name}"`;
        results.push({ toolCallId: tc.id, name: tc.name, content: errorContent });
        yield { type: 'tool_result', id: tc.id, content: errorContent };
        continue;
      }

      const output = await tool.execute(tc.arguments);
      results.push({ toolCallId: tc.id, name: tc.name, content: output });
      yield { type: 'tool_result', id: tc.id, content: output };
    }

    // Add tool results, loop back for next iteration
    messages.push({ role: 'tool', results });
  }

  // Hit max iterations
  yield { type: 'loop_complete', output: 'Reached maximum tool iterations.', stopReason: 'max_iterations' };
}
