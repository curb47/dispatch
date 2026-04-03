import { type FunctionDeclaration, GoogleGenAI } from "@google/genai";
import type {
	ChatResponse,
	CompletionParams,
	Message,
	Provider,
	StreamEvent,
	ToolCall,
	ToolDefinition,
} from "./types";

const DEFAULT_MODEL = "gemini-2.5-flash";

export class GeminiProvider implements Provider {
	private ai: GoogleGenAI;
	private model: string;

	constructor(apiKey: string, model = DEFAULT_MODEL) {
		this.ai = new GoogleGenAI({ apiKey });
		this.model = model;
	}

	async chat(
		messages: Message[],
		tools: ToolDefinition[],
	): Promise<ChatResponse> {
		const contents = messages.map(convertMessage);
		const config = buildConfig(tools);

		const response = await this.ai.models.generateContent({
			model: this.model,
			contents,
			config,
		});

		const text = response.text ?? null;
		const parts = response.candidates?.[0]?.content?.parts ?? [];
		const toolCalls = extractToolCallsFromParts(parts as RawPart[]);

		return { text: toolCalls.length > 0 ? null : text, toolCalls };
	}

	async *stream(params: CompletionParams): AsyncIterable<StreamEvent> {
		const contents = params.messages.map(convertMessage);
		const config = buildConfig(params.tools ?? []);

		const responseStream = await this.ai.models.generateContentStream({
			model: params.model ?? this.model,
			contents,
			config,
		});

		const seenToolCallIds = new Map<string, ToolCall>();
		let usageData: { inputTokens: number; outputTokens: number } | undefined;

		for await (const chunk of responseStream) {
			const text = chunk.text;
			if (text) {
				yield { type: "text_delta", content: text };
			}

			const parts = chunk.candidates?.[0]?.content?.parts ?? [];
			for (const tc of extractToolCallsFromParts(parts as RawPart[])) {
				seenToolCallIds.set(tc.id, tc);
			}

			if (chunk.usageMetadata) {
				usageData = {
					inputTokens: chunk.usageMetadata.promptTokenCount ?? 0,
					outputTokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
				};
			}
		}

		for (const toolCall of seenToolCallIds.values()) {
			yield { type: "tool_call", toolCall };
		}

		yield { type: "done", usage: usageData };
	}
}

export function createGeminiProvider(apiKey: string, model?: string): Provider {
	return new GeminiProvider(apiKey, model);
}

type RawPart = {
	functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
	thoughtSignature?: string;
	text?: string;
};

function extractToolCallsFromParts(parts: RawPart[]): ToolCall[] {
	const toolCalls: ToolCall[] = [];
	for (const part of parts) {
		if (!part.functionCall) continue;
		const fc = part.functionCall;
		const toolCall: ToolCall = {
			id: fc.id ?? `call_${crypto.randomUUID()}`,
			name: fc.name ?? "",
			arguments: fc.args ?? {},
		};
		if (part.thoughtSignature) {
			toolCall.providerMetadata = { thoughtSignature: part.thoughtSignature };
		}
		toolCalls.push(toolCall);
	}
	return toolCalls;
}

function buildConfig(tools: ToolDefinition[]): Record<string, unknown> {
	if (tools.length === 0) return {};
	return {
		tools: [
			{
				functionDeclarations: tools.map(
					(t): FunctionDeclaration => ({
						name: t.name,
						description: t.description,
						parametersJsonSchema: t.parameters,
					}),
				),
			},
		],
	};
}

function convertMessage(msg: Message): Record<string, unknown> {
	switch (msg.role) {
		case "user":
			return {
				role: "user",
				parts: [{ text: msg.content }],
			};

		case "assistant": {
			const parts: Record<string, unknown>[] = [];
			if (msg.content) {
				parts.push({ text: msg.content });
			}
			if (msg.toolCalls) {
				for (const tc of msg.toolCalls) {
					const part: Record<string, unknown> = {
						functionCall: {
							id: tc.id,
							name: tc.name,
							args: tc.arguments,
						},
					};
					if (tc.providerMetadata?.thoughtSignature) {
						part.thoughtSignature = tc.providerMetadata.thoughtSignature;
					}
					parts.push(part);
				}
			}
			return { role: "model", parts };
		}

		case "tool": {
			const parts = msg.results.map((r) => ({
				functionResponse: {
					id: r.toolCallId,
					name: r.name,
					response: { result: r.content },
				},
			}));
			return { role: "user", parts };
		}
	}
}
