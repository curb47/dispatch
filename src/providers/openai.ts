import OpenAI from "openai";
import type { Provider, Message, ToolDefinition, ChatResponse, ToolCall, CompletionParams, StreamEvent } from "./types";

export class OpenAIProvider implements Provider {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model = "gpt-4o") {
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  async chat(messages: Message[], tools: ToolDefinition[]): Promise<ChatResponse> {
    const openaiMessages = messages.flatMap(convertMessage);

    const params: OpenAI.ChatCompletionCreateParams = {
      model: this.model,
      messages: openaiMessages,
    };

    if (tools.length > 0) {
      params.tools = tools.map((t) => ({
        type: "function" as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }

    const response = await this.client.chat.completions.create(params);

    const choice = response.choices[0];
    const text = choice.message.content || null;
    const toolCalls: ToolCall[] = [];

    if (choice.message.tool_calls) {
      for (const tc of choice.message.tool_calls) {
        if (tc.type !== "function") continue;
        toolCalls.push({
          id: tc.id,
          name: tc.function.name,
          arguments: JSON.parse(tc.function.arguments),
        });
      }
    }

    return { text, toolCalls };
  }

  async *stream(params: CompletionParams): AsyncIterable<StreamEvent> {
    const openaiMessages = params.messages.flatMap(convertMessage);

    const streamParams: OpenAI.ChatCompletionCreateParams = {
      model: params.model ?? this.model,
      messages: openaiMessages,
      stream: true,
      stream_options: { include_usage: true },
    };

    if (params.tools && params.tools.length > 0) {
      streamParams.tools = params.tools.map((t) => ({
        type: "function" as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }

    // Accumulate tool call deltas (OpenAI sends them incrementally)
    const toolCallAccumulators = new Map<number, { id: string; name: string; arguments: string }>();
    let usageData: { inputTokens: number; outputTokens: number } | undefined;

    const stream = await this.client.chat.completions.create(streamParams);

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;

      // Usage arrives in the final chunk (no choices/delta)
      if (chunk.usage) {
        usageData = {
          inputTokens: chunk.usage.prompt_tokens,
          outputTokens: chunk.usage.completion_tokens,
        };
      }

      if (!delta) continue;

      if (delta.content) {
        yield { type: 'text_delta', content: delta.content };
      }

      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          const existing = toolCallAccumulators.get(tc.index);
          if (existing) {
            if (tc.function?.arguments) {
              existing.arguments += tc.function.arguments;
            }
          } else {
            toolCallAccumulators.set(tc.index, {
              id: tc.id ?? '',
              name: tc.function?.name ?? '',
              arguments: tc.function?.arguments ?? '',
            });
          }
        }
      }
    }

    // Yield assembled tool calls after stream completes
    for (const [, tc] of toolCallAccumulators) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.arguments);
      } catch {
        parsedArgs = { _raw: tc.arguments };
      }
      yield {
        type: 'tool_call',
        toolCall: { id: tc.id, name: tc.name, arguments: parsedArgs },
      };
    }

    yield { type: 'done', usage: usageData };
  }
}

// Keep factory function as a convenience alias
export function createOpenAIProvider(apiKey: string, model = "gpt-4o"): Provider {
  return new OpenAIProvider(apiKey, model);
}

function convertMessage(msg: Message): OpenAI.ChatCompletionMessageParam[] {
  switch (msg.role) {
    case "user":
      return [{ role: "user", content: msg.content }];

    case "assistant": {
      const result: OpenAI.ChatCompletionAssistantMessageParam = {
        role: "assistant",
        content: msg.content || null,
      };
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        result.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function" as const,
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments),
          },
        }));
      }
      return [result];
    }

    case "tool": {
      return msg.results.map((r) => ({
        role: "tool" as const,
        tool_call_id: r.toolCallId,
        content: r.content,
      }));
    }
  }
}
