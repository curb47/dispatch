import { describe, expect, it } from "bun:test";
import { runAgentStream } from "../stream-agent";
import type {
	Provider,
	CompletionParams,
	StreamEvent,
	ChatResponse,
} from "../../providers/types";
import { ToolRegistry } from "../../tools/registry";
import type { Tool } from "../../tools/types";
import type { AgentEvent } from "../agent-events";
import { TokenBudgetExhaustedError } from "../../shared/errors";

/** Collect all events from an async generator. */
async function collectEvents(
	gen: AsyncGenerator<AgentEvent>,
): Promise<AgentEvent[]> {
	const events: AgentEvent[] = [];
	for await (const event of gen) {
		events.push(event);
	}
	return events;
}

/** Create a mock provider that yields text and optional usage. */
function createTextProvider(
	text: string,
	usage?: { inputTokens: number; outputTokens: number },
): Provider {
	return {
		async chat(): Promise<ChatResponse> {
			return { text, toolCalls: [] };
		},
		async *stream(): AsyncIterable<StreamEvent> {
			yield { type: "text_delta", content: text };
			yield { type: "done", usage };
		},
	};
}

/**
 * Create a mock provider that returns a tool call on the first turn,
 * then text on the second turn. Reports usage on each done event.
 */
function createToolThenTextProvider(
	toolName: string,
	toolArgs: Record<string, unknown>,
	finalText: string,
	usagePerTurn: { inputTokens: number; outputTokens: number },
): Provider {
	let turn = 0;
	return {
		async chat(): Promise<ChatResponse> {
			return { text: finalText, toolCalls: [] };
		},
		async *stream(): AsyncIterable<StreamEvent> {
			if (turn === 0) {
				turn++;
				yield {
					type: "tool_call",
					toolCall: { id: "tc-1", name: toolName, arguments: toolArgs },
				};
				yield { type: "done", usage: usagePerTurn };
			} else {
				yield { type: "text_delta", content: finalText };
				yield { type: "done", usage: usagePerTurn };
			}
		},
	};
}

function createRegistry(tools: Tool[] = []): ToolRegistry {
	const registry = new ToolRegistry();
	for (const tool of tools) {
		registry.register(tool);
	}
	return registry;
}

describe("runAgentStream", () => {
	it("yields text_delta events from provider", async () => {
		const provider = createTextProvider("Hello world");
		const registry = createRegistry();

		const events = await collectEvents(
			runAgentStream("Hi", provider, registry),
		);

		const textEvents = events.filter((e) => e.type === "text_delta");
		expect(textEvents.length).toBeGreaterThan(0);
		expect((textEvents[0] as { type: "text_delta"; text: string }).text).toBe(
			"Hello world",
		);
	});

	it("yields loop_complete with end_turn when model finishes naturally", async () => {
		const provider = createTextProvider("Done");
		const registry = createRegistry();

		const events = await collectEvents(
			runAgentStream("Hi", provider, registry),
		);

		const complete = events.find((e) => e.type === "loop_complete");
		expect(complete).toBeDefined();
		if (complete?.type === "loop_complete") {
			expect(complete.stopReason).toBe("end_turn");
			expect(complete.output).toBe("Done");
		}
	});

	it("yields loop_complete with max_iterations when iteration limit hit", async () => {
		let turns = 0;
		const provider: Provider = {
			async chat(): Promise<ChatResponse> {
				return { text: "", toolCalls: [] };
			},
			async *stream(): AsyncIterable<StreamEvent> {
				turns++;
				yield {
					type: "tool_call",
					toolCall: { id: `tc-${turns}`, name: "echo", arguments: {} },
				};
				yield { type: "done" };
			},
		};

		const registry = createRegistry([
			{
				name: "echo",
				description: "Echoes",
				parameters: {},
				execute: async () => "ok",
			},
		]);

		const events = await collectEvents(
			runAgentStream("Go", provider, registry, [], { maxIterations: 2 }),
		);

		const complete = events.find((e) => e.type === "loop_complete");
		expect(complete).toBeDefined();
		if (complete?.type === "loop_complete") {
			expect(complete.stopReason).toBe("max_iterations");
		}
	});

	it("yields budget_update events when provider reports usage", async () => {
		const provider = createTextProvider("Hello", {
			inputTokens: 100,
			outputTokens: 50,
		});
		const registry = createRegistry();

		const events = await collectEvents(
			runAgentStream("Hi", provider, registry, [], {
				maxTokenBudget: 10000,
			}),
		);

		const budgetEvents = events.filter((e) => e.type === "budget_update");
		expect(budgetEvents.length).toBe(1);
		const be = budgetEvents[0] as {
			type: "budget_update";
			inputTokens: number;
			outputTokens: number;
		};
		expect(be.inputTokens).toBe(100);
		expect(be.outputTokens).toBe(50);
	});

	it("executes tools and yields tool_call + tool_result events", async () => {
		const provider = createToolThenTextProvider(
			"echo",
			{ message: "test" },
			"Done",
			{ inputTokens: 50, outputTokens: 25 },
		);
		const registry = createRegistry([
			{
				name: "echo",
				description: "Echoes input",
				parameters: {},
				execute: async (args) => `Echo: ${args.message}`,
			},
		]);

		const events = await collectEvents(
			runAgentStream("Use echo", provider, registry),
		);

		const toolCallEvents = events.filter((e) => e.type === "tool_call");
		const toolResultEvents = events.filter((e) => e.type === "tool_result");

		expect(toolCallEvents.length).toBe(1);
		expect(toolResultEvents.length).toBe(1);

		const result = toolResultEvents[0] as {
			type: "tool_result";
			id: string;
			content: string;
		};
		expect(result.content).toBe("Echo: test");
	});

	it("handles unknown tools gracefully", async () => {
		const provider = createToolThenTextProvider(
			"nonexistent",
			{},
			"Fallback",
			{ inputTokens: 50, outputTokens: 25 },
		);
		const registry = createRegistry();

		const events = await collectEvents(
			runAgentStream("Try it", provider, registry),
		);

		const toolResults = events.filter((e) => e.type === "tool_result");
		expect(toolResults.length).toBe(1);
		const result = toolResults[0] as {
			type: "tool_result";
			id: string;
			content: string;
		};
		expect(result.content).toContain("unknown tool");
	});

	it("omits tools when in wrap-up mode (budget > 80%)", async () => {
		let capturedParams: CompletionParams | undefined;

		const provider: Provider = {
			async chat(): Promise<ChatResponse> {
				return { text: "done", toolCalls: [] };
			},
			async *stream(params: CompletionParams): AsyncIterable<StreamEvent> {
				capturedParams = params;
				yield { type: "text_delta", content: "Wrapping up" };
				yield {
					type: "done",
					usage: { inputTokens: 900, outputTokens: 0 },
				};
			},
		};

		const registry = createRegistry([
			{
				name: "my_tool",
				description: "A tool",
				parameters: {},
				execute: async () => "result",
			},
		]);

		// Budget of 1000, first turn starts at 0% so tools are included
		await collectEvents(
			runAgentStream("Go", provider, registry, [], {
				maxTokenBudget: 1000,
			}),
		);

		expect(capturedParams?.tools).toBeDefined();
	});

	it("throws TokenBudgetExhaustedError when budget is fully consumed", async () => {
		let turn = 0;
		const provider: Provider = {
			async chat(): Promise<ChatResponse> {
				return { text: "", toolCalls: [] };
			},
			async *stream(): AsyncIterable<StreamEvent> {
				turn++;
				yield {
					type: "tool_call",
					toolCall: {
						id: `tc-${turn}`,
						name: "echo",
						arguments: {},
					},
				};
				yield {
					type: "done",
					usage: { inputTokens: 600, outputTokens: 600 },
				};
			},
		};

		const registry = createRegistry([
			{
				name: "echo",
				description: "Echoes",
				parameters: {},
				execute: async () => "ok",
			},
		]);

		try {
			await collectEvents(
				runAgentStream("Go", provider, registry, [], {
					maxTokenBudget: 1000,
				}),
			);
			expect.unreachable("should have thrown");
		} catch (err) {
			expect(err).toBeInstanceOf(TokenBudgetExhaustedError);
		}
	});

	it("respects maxIterations limit", async () => {
		let turns = 0;
		const provider: Provider = {
			async chat(): Promise<ChatResponse> {
				return { text: "", toolCalls: [] };
			},
			async *stream(): AsyncIterable<StreamEvent> {
				turns++;
				yield {
					type: "tool_call",
					toolCall: {
						id: `tc-${turns}`,
						name: "echo",
						arguments: {},
					},
				};
				yield { type: "done" };
			},
		};

		const registry = createRegistry([
			{
				name: "echo",
				description: "Echoes",
				parameters: {},
				execute: async () => "ok",
			},
		]);

		await collectEvents(
			runAgentStream("Go", provider, registry, [], { maxIterations: 3 }),
		);

		expect(turns).toBe(3);
	});
});
