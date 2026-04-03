/**
 * Auto-routed streaming executor.
 *
 * Loads all active agents and workflows for the tenant, uses the
 * brute-force Router to pick the best match, then delegates to
 * either executeAgentStream or executeWorkflowStream.
 *
 * Yields a routing_decision event before execution events so the
 * client knows which resource was selected and why.
 */

import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { agentDefinitions, workflowDefinitions } from "../db/schema";
import type { Message } from "../providers/types";
import { Router } from "../router/router";
import type { AvailableResources } from "../router/types";
import type { AgentEvent } from "./agent-events";
import { type ExecutionOverrides, executeAgentStream } from "./executor";
import { createProviderForAgent } from "./provider-factory";
import type { WorkflowEvent } from "./workflow-events";
import { executeWorkflowStream } from "./workflow-runner";

const ROUTING_PROVIDER_ID = "openai";
const ROUTING_MODEL = "gpt-4o-mini";

export async function* executeRoutedStream(
	input: string,
	tenantId: string,
	userId: string,
	history: Message[] = [],
	overrides?: ExecutionOverrides,
): AsyncGenerator<AgentEvent | WorkflowEvent> {
	// 1. Load all active agents for this tenant
	const agents = await db
		.select({
			id: agentDefinitions.id,
			name: agentDefinitions.name,
			description: agentDefinitions.description,
			capabilities: agentDefinitions.capabilities,
		})
		.from(agentDefinitions)
		.where(
			and(
				eq(agentDefinitions.tenantId, tenantId),
				eq(agentDefinitions.status, "active"),
			),
		);

	// 2. Load all active workflows for this tenant
	const workflows = await db
		.select({
			id: workflowDefinitions.id,
			name: workflowDefinitions.name,
			description: workflowDefinitions.description,
		})
		.from(workflowDefinitions)
		.where(
			and(
				eq(workflowDefinitions.tenantId, tenantId),
				eq(workflowDefinitions.status, "active"),
			),
		);

	if (agents.length === 0 && workflows.length === 0) {
		yield {
			type: "error",
			error: "No active agents or workflows available for this tenant",
			stopReason: "provider_error",
		};
		return;
	}

	// 3. Build available resources
	const available: AvailableResources = {
		agents,
		workflows,
		skills: [],
	};

	// 4. Route the query (router always uses its own provider, not the override)
	const routerProvider = createProviderForAgent(
		ROUTING_PROVIDER_ID,
		ROUTING_MODEL,
	);
	const router = new Router(routerProvider, ROUTING_MODEL);
	const lastRoutedAgent = overrides?.clientContext?.lastRoutedAgent;
	const decision = await router.route(
		input,
		available,
		history,
		lastRoutedAgent,
	);

	// 5. Handle routing decision
	if (decision.type === "agent") {
		// LLM may return the agent name instead of UUID — resolve either way
		const matched =
			agents.find((a) => a.id === decision.agentId) ??
			agents.find((a) => a.name === decision.agentId);
		const agentId = matched?.id ?? decision.agentId;
		const agentName = matched?.name ?? "unknown";

		yield {
			type: "routing_decision",
			agentId,
			agentName,
			reasoning: decision.reasoning,
		};

		const agentInput = decision.suggestedInput ?? input;
		yield* executeAgentStream(
			agentId,
			agentInput,
			tenantId,
			userId,
			history,
			overrides,
		);
		return;
	}

	if (decision.type === "workflow") {
		const matchedWf =
			workflows.find((w) => w.id === decision.workflowId) ??
			workflows.find((w) => w.name === decision.workflowId);
		const workflowId = matchedWf?.id ?? decision.workflowId;
		const workflowName = matchedWf?.name ?? "unknown";

		yield {
			type: "routing_decision",
			workflowId,
			workflowName,
			reasoning: decision.reasoning,
		};

		yield* executeWorkflowStream(
			workflowId,
			{ query: input },
			tenantId,
			userId,
			overrides,
		);
		return;
	}

	// no_match — fall back to first available agent rather than erroring
	const fallback = agents[0];
	if (!fallback) {
		yield { type: "error", error: decision.reasoning, stopReason: "provider_error" };
		return;
	}

	yield {
		type: "routing_decision",
		agentId: fallback.id,
		agentName: fallback.name,
		reasoning: `No specific match found. Falling back to ${fallback.name}.`,
	};

	yield* executeAgentStream(
		fallback.id,
		input,
		tenantId,
		userId,
		history,
		overrides,
	);
}
