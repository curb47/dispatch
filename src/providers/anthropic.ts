import Anthropic from "@anthropic-ai/sdk";
import type {
  Provider,
  Message,
  ToolDefinition,
  ChatResponse,
  ToolCall,
  CompletionParams,
  StreamEvent
} from "./types";
import type { MessageStreamParams } from "@anthropic-ai/sdk/resources";

const DEFAULT_MODEL = "claude-sonnet-4-5-20250929";

export class AnthropicProvider implements Provider {
  private client: Anthropic;
  private model: string;

  constructor(apiKey: string, model?: string) {
    this.client = new Anthropic({ apiKey });
    this.model = model || DEFAULT_MODEL;
  }

  async chat(messages: Message[], tools: ToolDefinition[]): Promise<ChatResponse> {
    const anthropicMessages = messages.map(convertMessage);

    const params: Anthropic.MessageCreateParams = {
      model: this.model,
      max_tokens: 4096,
      messages: anthropicMessages,
    };

    if (tools.length > 0) {
      params.tools = tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters as Anthropic.Tool.InputSchema,
      }));
    }

    const response = await this.client.messages.create(params);

    let text: string | null = null;
    const toolCalls: ToolCall[] = [];

    for (const block of response.content) {
      if (block.type === "text") {
        text = block.text;
      } else if (block.type === "tool_use") {
        toolCalls.push({
          id: block.id,
          name: block.name,
          arguments: block.input as Record<string, unknown>,
        });
      }
    }

    return { text, toolCalls };
  }

  async *stream(params: CompletionParams): AsyncIterable<StreamEvent> {
    const selectedModel = params.model || this.model;
    const anthropicMessages = params.messages.map(convertMessage);

    const anthropicParams: MessageStreamParams = {
      model: selectedModel,
      max_tokens: params.maxTokens ?? 4096,
      stream: true,
      messages: anthropicMessages
    }
    if (params.temperature !== undefined) {
      anthropicParams.temperature = params.temperature
    }
    if (params.tools && params.tools.length > 0) {
      anthropicParams.tools = params.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters as Anthropic.Tool.InputSchema,
      }));
    }

    const stream = this.client.messages.stream(anthropicParams);

    // Accumulate tool calls (Anthropic sends them incrementally as content blocks)
    const toolCallAccumulators = new Map<number, { id: string; name: string; arguments: string }>();

    for await (const event of stream) {
      if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
        toolCallAccumulators.set(event.index, {
          id: event.content_block.id,
          name: event.content_block.name,
          arguments: '',
        });
      }
      else if (event.type === "content_block_delta") {
        if (event.delta.type === "text_delta") {
          yield { type: "text_delta", content: event.delta.text };
        } else if (event.delta.type === "input_json_delta") {
          const existing = toolCallAccumulators.get(event.index);
          if (existing) {
            existing.arguments += event.delta.partial_json;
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

    // Extract usage from the final message
    const finalMessage = await stream.finalMessage();
    yield {
      type: 'done',
      usage: {
        inputTokens: finalMessage.usage.input_tokens,
        outputTokens: finalMessage.usage.output_tokens,
      },
    };
  }
}

/** Convenience factory — delegates to the class. */
export function createAnthropicProvider(apiKey: string, model?: string): Provider {
  return new AnthropicProvider(apiKey, model);
}

function convertMessage(msg: Message): Anthropic.MessageParam {
  switch (msg.role) {
    case "user":
      return { role: "user", content: msg.content };

    case "assistant": {
      const content: Anthropic.ContentBlockParam[] = [];
      if (msg.content) {
        content.push({ type: "text", text: msg.content });
      }
      if (msg.toolCalls) {
        for (const tc of msg.toolCalls) {
          content.push({
            type: "tool_use",
            id: tc.id,
            name: tc.name,
            input: tc.arguments,
          });
        }
      }
      return { role: "assistant", content };
    }

    // Anthropic's Messages API has no "tool" role — tool results must be
    // sent as "user" messages with tool_result content blocks.
    case "tool": {
      const content: Anthropic.ToolResultBlockParam[] = msg.results.map((r) => ({
        type: "tool_result",
        tool_use_id: r.toolCallId,
        content: r.content,
      }));
      return { role: "user", content };
    }
  }
}
