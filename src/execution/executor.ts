/**
 * Agent executor — supports both synchronous (JSON) and streaming (SSE) execution.
 *
 * Loads agent definition + tools from DB, creates a provider,
 * runs the agent loop, persists an execution record.
 */

import { and, eq } from "drizzle-orm";
import { runAgent } from "../agent";
import { db } from "../db/client";
import { agentDefinitions, agentExecutions } from "../db/schema";
import type { Message } from "../providers/types";
import { NotFoundError } from "../shared/errors";
import type { AgentEvent } from "./agent-events";
import type { ClientContext } from "./builtin-tools";
import { recordExecutionMetrics, type MetricsContext } from "./metrics-collector";
import { createProviderForAgent } from "./provider-factory";
import { classifyError, stopReasonToStatus, type StopReason } from "./stop-reasons";
import { runAgentStream } from "./stream-agent";
import { withTimeout } from "./timeout";
import { loadToolsForAgent } from "./tool-loader";
import type { SandboxContext } from "./tool-sandbox";

export interface ExecutionResult {
	executionId: string;
	status: "completed" | "failed";
	output: string | null;
	error: string | null;
}

export interface ExecutionOverrides {
	providerId?: string;
	model?: string;
	clientContext?: ClientContext;
}

/**
 * Load and validate agent, tools, and provider. Shared between sync and streaming execution.
 */
async function prepareExecution(
	agentId: string,
	input: string,
	tenantId: string,
	userId: string,
	overrides?: ExecutionOverrides,
) {
	const [agent] = await db
		.select()
		.from(agentDefinitions)
		.where(
			and(
				eq(agentDefinitions.id, agentId),
				eq(agentDefinitions.tenantId, tenantId),
			),
		);

	if (!agent) throw new NotFoundError("Agent", agentId);
	if (agent.status !== "active") {
		throw new Error(
			`Agent "${agent.name}" is not active (status: ${agent.status})`,
		);
	}

	const clientContext = overrides?.clientContext
		? { ...overrides.clientContext, tenantId }
		: undefined;

	const effectiveProviderId = overrides?.providerId ?? agent.providerId;
	const effectiveModel = overrides?.model ?? agent.model;
	const provider = createProviderForAgent(effectiveProviderId, effectiveModel);

	const [execution] = await db
		.insert(agentExecutions)
		.values({
			agentDefinitionId: agentId,
			tenantId,
			userId,
			status: "running",
			input: { query: input },
			startedAt: new Date(),
		})
		.returning();

	const sandboxContext: SandboxContext = {
		executionId: execution.id,
		tenantId,
		agentPermissions: agent.requiredPermissions,
		iteration: 0,
	};

	const registry = await loadToolsForAgent(
		agentId,
		clientContext,
		sandboxContext,
	);

	return { agent, registry, provider, execution };
}

/**
 * Synchronous execution — returns complete result as JSON.
 */
export async function executeAgent(
	agentId: string,
	input: string,
	tenantId: string,
	userId: string,
	history: Message[] = [],
	overrides?: ExecutionOverrides,
): Promise<ExecutionResult> {
	const { agent, registry, provider, execution } = await prepareExecution(
		agentId,
		input,
		tenantId,
		userId,
		overrides,
	);

	try {
		const output = await runAgent(input, provider, registry, history, {
			systemPrompt: agent.systemPrompt,
			maxIterations: agent.maxIterations,
		});

		await db
			.update(agentExecutions)
			.set({
				status: "completed",
				output: { text: output },
				completedAt: new Date(),
			})
			.where(eq(agentExecutions.id, execution.id));

		return {
			executionId: execution.id,
			status: "completed",
			output,
			error: null,
		};
	} catch (err) {
		const errorMessage = err instanceof Error ? err.message : String(err);

		await db
			.update(agentExecutions)
			.set({ status: "failed", error: errorMessage, completedAt: new Date() })
			.where(eq(agentExecutions.id, execution.id));

		return {
			executionId: execution.id,
			status: "failed",
			output: null,
			error: errorMessage,
		};
	}
}

/**
 * Streaming execution — yields AgentEvents in real-time via async generator.
 */
export async function* executeAgentStream(
	agentId: string,
	input: string,
	tenantId: string,
	userId: string,
	history: Message[] = [],
	overrides?: ExecutionOverrides,
): AsyncGenerator<AgentEvent> {
	const { agent, registry, provider, execution } = await prepareExecution(
		agentId,
		input,
		tenantId,
		userId,
		overrides,
	);

	const metricsCtx: MetricsContext = {
		tenantId,
		executionId: execution.id,
		definitionId: agentId,
		definitionName: agent.name,
		providerId: overrides?.providerId ?? agent.providerId,
		model: overrides?.model ?? agent.model,
		startedAt: execution.startedAt ?? new Date(),
	};

	try {
		let finalOutput = "";
		let lastInputTokens = 0;
		let lastOutputTokens = 0;
		let currentIteration = 0;
		let toolCallCount = 0;
		let stopReason: StopReason = "end_turn";

		const rawStream = runAgentStream(input, provider, registry, history, {
			systemPrompt: agent.systemPrompt,
			maxIterations: agent.maxIterations,
			maxTokenBudget: agent.maxTokenBudget,
		});
		const stream = withTimeout(rawStream, agent.timeoutMs);

		for await (const event of stream) {
			// Capture stop reason from the loop_complete event (don't forward it)
			if (event.type === "loop_complete") {
				stopReason = event.stopReason;
				finalOutput = event.output || finalOutput;
				continue;
			}

			yield event;

			if (event.type === "text_delta") {
				finalOutput += event.text;
			}

			if (event.type === "tool_call") {
				toolCallCount++;
			}

			// Checkpoint on each budget_update (fires once per LLM turn)
			if (event.type === "budget_update") {
				lastInputTokens = event.inputTokens;
				lastOutputTokens = event.outputTokens;
				currentIteration++;

				db.update(agentExecutions)
					.set({
						currentIteration,
						totalInputTokens: lastInputTokens,
						totalOutputTokens: lastOutputTokens,
					})
					.where(eq(agentExecutions.id, execution.id))
					.catch(() => {}); // checkpoint is best-effort
			}
		}

		const status = stopReasonToStatus(stopReason);

		await db
			.update(agentExecutions)
			.set({
				status,
				output: { text: finalOutput },
				currentIteration,
				totalInputTokens: lastInputTokens,
				totalOutputTokens: lastOutputTokens,
				metadata: { stopReason },
				completedAt: new Date(),
			})
			.where(eq(agentExecutions.id, execution.id));

		await recordExecutionMetrics(metricsCtx, {
			status,
			stopReason,
			inputTokens: lastInputTokens,
			outputTokens: lastOutputTokens,
			iterationCount: currentIteration,
			toolCallCount,
		});

		yield { type: "done", executionId: execution.id, output: finalOutput, stopReason };
	} catch (err) {
		const stopReason = classifyError(err);
		const status = stopReasonToStatus(stopReason);
		const errorMessage = err instanceof Error ? err.message : String(err);

		await db
			.update(agentExecutions)
			.set({
				status,
				error: errorMessage,
				metadata: { stopReason },
				completedAt: new Date(),
			})
			.where(eq(agentExecutions.id, execution.id));

		await recordExecutionMetrics(metricsCtx, {
			status,
			stopReason,
			inputTokens: 0,
			outputTokens: 0,
			iterationCount: 0,
			toolCallCount: 0,
			errorMessage,
		});

		yield { type: "error", error: errorMessage, stopReason };
	}
}
