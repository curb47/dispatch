export interface ToolCall {
	id: string;
	name: string;
	arguments: Record<string, unknown>;
	providerMetadata?: Record<string, unknown>;
}

export interface ToolResult {
	toolCallId: string;
	name: string;
	content: string;
}

export type Message =
	| { role: "user"; content: string }
	| { role: "assistant"; content: string; toolCalls?: ToolCall[] }
	| { role: "tool"; results: ToolResult[] };

export interface ToolDefinition {
	name: string;
	description: string;
	parameters: Record<string, unknown>; // JSON Schema
}

export interface ChatResponse {
	text: string | null;
	toolCalls: ToolCall[];
}

export interface TokenUsage {
	inputTokens: number;
	outputTokens: number;
}

export interface StreamEvent {
	type: string;
	content?: string;
	toolCall?: ToolCall;
	usage?: TokenUsage;
	metadata?: Record<string, unknown>;
}

export interface CompletionParams {
	model?: string;
	messages: Message[];
	tools?: ToolDefinition[];
	maxTokens?: number;
	temperature?: number;
}

export interface Provider {
	chat(messages: Message[], tools: ToolDefinition[]): Promise<ChatResponse>;
	stream(params: CompletionParams): AsyncIterable<StreamEvent>;
}
