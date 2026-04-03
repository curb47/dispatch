import type { Provider, Message, ToolResult } from "./providers/types";
import type { ToolRegistry } from "./tools/registry";

const MAX_ITERATIONS = 10;

export interface AgentOptions {
  systemPrompt?: string;
  maxIterations?: number;
  maxTokenBudget?: number;
}

export async function runAgent(
  prompt: string,
  provider: Provider,
  registry: ToolRegistry,
  conversationHistory: Message[] = [],
  options: AgentOptions = {},
): Promise<string> {
  const maxIter = options.maxIterations ?? MAX_ITERATIONS;
  const messages: Message[] = [];

  // Prepend system prompt if provided and not already in history
  if (options.systemPrompt && conversationHistory.length === 0) {
    messages.push({ role: "user", content: options.systemPrompt });
    messages.push({ role: "assistant", content: "Understood. I will follow these instructions." });
  }

  messages.push(...conversationHistory);
  messages.push({ role: "user", content: prompt });

  const tools = registry.getDefinitions();

  for (let i = 0; i < maxIter; i++) {
    const response = await provider.chat(messages, tools);

    if (response.toolCalls.length === 0) {
      // No tool calls — we're done
      const finalText = response.text ?? "(no response)";

      // Add the assistant reply to history for future turns
      messages.push({ role: "assistant", content: finalText });
      conversationHistory.length = 0;
      conversationHistory.push(...messages);

      return finalText;
    }

    // Add assistant message with tool calls
    messages.push({
      role: "assistant",
      content: response.text ?? "",
      toolCalls: response.toolCalls,
    });

    // Execute each tool call
    const results: ToolResult[] = [];
    for (const tc of response.toolCalls) {
      const tool = registry.get(tc.name);
      if (!tool) {
        results.push({
          toolCallId: tc.id,
          name: tc.name,
          content: `Error: unknown tool "${tc.name}"`,
        });
        continue;
      }

      console.log(`  [tool] ${tc.name}(${JSON.stringify(tc.arguments)})`);
      const output = await tool.execute(tc.arguments);
      console.log(`  [result] ${output}`);
      results.push({ toolCallId: tc.id, name: tc.name, content: output });
    }

    // Add tool results
    messages.push({ role: "tool", results });
  }

  // Safety: if we hit max iterations
  const lastText = "Reached maximum tool iterations. Here's what I have so far.";
  conversationHistory.length = 0;
  conversationHistory.push(...messages);
  return lastText;
}
