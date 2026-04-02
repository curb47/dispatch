/**
 * Sequential workflow execution engine.
 *
 * Loads workflow definition, resolves step order (topological sort
 * respecting dependsOn), runs each step sequentially, and passes
 * prior step outputs as context to downstream steps.
 *
 * Supports two step types:
 *   - agent: runs an agent with tools, streams AgentEvents
 *   - approval: pauses the workflow, waits for user input via resume
 *
 * Yields WorkflowEvents throughout for SSE streaming.
 */

import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import {
	agentDefinitions,
	workflowDefinitions,
	workflowExecutions,
} from "../db/schema";
import { NotFoundError } from "../shared/errors";
import { type ExecutionOverrides, executeAgentStream } from "./executor";
import type { WorkflowEvent } from "./workflow-events";
import type { AgentWorkflowStep, WorkflowStep } from "./workflow-types";

/**
 * Start a new workflow execution. Runs steps until completion or
 * an approval step pauses the workflow.
 */
export async function* executeWorkflowStream(
	workflowId: string,
	input: Record<string, unknown>,
	tenantId: string,
	userId: string,
	overrides?: ExecutionOverrides,
): AsyncGenerator<WorkflowEvent> {
	const [workflow] = await db
		.select()
		.from(workflowDefinitions)
		.where(
			and(
				eq(workflowDefinitions.id, workflowId),
				eq(workflowDefinitions.tenantId, tenantId),
			),
		);

	if (!workflow) throw new NotFoundError("Workflow", workflowId);
	if (workflow.status !== "active") {
		yield {
			type: "workflow_failed",
			executionId: "",
			error: `Workflow is not active (status: ${workflow.status})`,
		};
		return;
	}

	const steps = workflow.steps as WorkflowStep[];
	const ordered = topologicalSort(steps);

	const [execution] = await db
		.insert(workflowExecutions)
		.values({
			workflowDefinitionId: workflowId,
			tenantId,
			userId,
			status: "running",
			input,
			startedAt: new Date(),
		})
		.returning();

	yield { type: "workflow_started", executionId: execution.id };

	yield* runStepsFrom(
		ordered,
		0,
		{},
		input,
		execution.id,
		tenantId,
		userId,
		overrides,
	);
}

/**
 * Resume a paused workflow after user approval.
 * Stores the user's response as the approval step output,
 * then continues with the remaining steps.
 */
export async function* resumeWorkflowStream(
	executionId: string,
	stepId: string,
	userResponse: string,
	tenantId: string,
	userId: string,
	overrides?: ExecutionOverrides,
): AsyncGenerator<WorkflowEvent> {
	const [execution] = await db
		.select()
		.from(workflowExecutions)
		.where(
			and(
				eq(workflowExecutions.id, executionId),
				eq(workflowExecutions.tenantId, tenantId),
			),
		);

	if (!execution) throw new NotFoundError("WorkflowExecution", executionId);
	if (execution.status !== "waiting_for_approval") {
		yield {
			type: "workflow_failed",
			executionId,
			error: `Execution is not waiting for approval (status: ${execution.status})`,
		};
		return;
	}

	const [workflow] = await db
		.select()
		.from(workflowDefinitions)
		.where(eq(workflowDefinitions.id, execution.workflowDefinitionId));

	if (!workflow)
		throw new NotFoundError("Workflow", execution.workflowDefinitionId);

	const steps = workflow.steps as WorkflowStep[];
	const ordered = topologicalSort(steps);

	// Rebuild step outputs from persisted state, add the approval response
	const stepOutputs = (execution.stepOutputs ?? {}) as Record<string, string>;
	stepOutputs[stepId] = userResponse;

	// Find the index of the approval step so we can continue after it
	const approvalIndex = ordered.findIndex((s) => s.id === stepId);
	if (approvalIndex === -1) {
		yield {
			type: "workflow_failed",
			executionId,
			error: `Step "${stepId}" not found in workflow`,
		};
		return;
	}

	// Mark approval step as completed
	yield { type: "step_completed", stepId, output: userResponse };

	// Update execution back to running
	await db
		.update(workflowExecutions)
		.set({ status: "running", stepOutputs })
		.where(eq(workflowExecutions.id, executionId));

	const input = execution.input as Record<string, unknown>;
	yield* runStepsFrom(
		ordered,
		approvalIndex + 1,
		stepOutputs,
		input,
		executionId,
		tenantId,
		userId,
		overrides,
	);
}

/**
 * Execute steps starting from a given index.
 * Shared between initial execution and resume-after-approval.
 */
async function* runStepsFrom(
	ordered: WorkflowStep[],
	startIndex: number,
	stepOutputs: Record<string, string>,
	workflowInput: Record<string, unknown>,
	executionId: string,
	tenantId: string,
	userId: string,
	overrides?: ExecutionOverrides,
): AsyncGenerator<WorkflowEvent> {
	for (let i = startIndex; i < ordered.length; i++) {
		const step = ordered[i];

		// --- Approval step: pause and wait for user ---
		if (step.type === "approval") {
			const priorOutput = getLatestDependencyOutput(step, stepOutputs);

			yield {
				type: "step_approval_requested",
				stepId: step.id,
				stepName: step.name,
				prompt: step.config.prompt,
				priorOutput,
			};

			await db
				.update(workflowExecutions)
				.set({
					status: "waiting_for_approval",
					stepStates: buildStepStates(ordered, stepOutputs, step.id),
					stepOutputs,
				})
				.where(eq(workflowExecutions.id, executionId));

			yield { type: "workflow_paused", executionId, pendingStepId: step.id };
			return;
		}

		// --- Agent step: run agent and stream events ---
		const agentName = await resolveAgentName(
			step.config.agentDefinitionId,
			tenantId,
		);
		yield {
			type: "step_started",
			stepId: step.id,
			stepName: step.name,
			agentName,
		};

		try {
			const agentInput = composeAgentStepInput(
				step,
				workflowInput,
				stepOutputs,
			);
			let stepOutput = "";

			for await (const event of executeAgentStream(
				step.config.agentDefinitionId,
				agentInput,
				tenantId,
				userId,
				[],
				overrides,
			)) {
				yield { type: "step_agent_event", stepId: step.id, event };

				if (event.type === "text_delta") {
					stepOutput += event.text;
				}
			}

			stepOutputs[step.id] = stepOutput;

			await db
				.update(workflowExecutions)
				.set({
					stepStates: buildStepStates(ordered, stepOutputs),
					stepOutputs,
				})
				.where(eq(workflowExecutions.id, executionId));

			yield { type: "step_completed", stepId: step.id, output: stepOutput };
		} catch (err) {
			const errorMessage = err instanceof Error ? err.message : String(err);

			await db
				.update(workflowExecutions)
				.set({ status: "failed", error: errorMessage, completedAt: new Date() })
				.where(eq(workflowExecutions.id, executionId));

			yield { type: "step_failed", stepId: step.id, error: errorMessage };
			yield { type: "workflow_failed", executionId, error: errorMessage };
			return;
		}
	}

	// All steps completed
	const lastStepId = ordered[ordered.length - 1].id;
	await db
		.update(workflowExecutions)
		.set({
			status: "completed",
			output: { finalOutput: stepOutputs[lastStepId] },
			completedAt: new Date(),
		})
		.where(eq(workflowExecutions.id, executionId));

	yield { type: "workflow_completed", executionId };
}

/** Build a stepStates object from current outputs, with optional pending step. */
function buildStepStates(
	ordered: WorkflowStep[],
	stepOutputs: Record<string, string>,
	pendingStepId?: string,
): Record<string, string> {
	const states: Record<string, string> = {};
	for (const s of ordered) {
		if (s.id === pendingStepId) {
			states[s.id] = "waiting_for_approval";
		} else if (s.id in stepOutputs) {
			states[s.id] = "completed";
		} else {
			states[s.id] = "pending";
		}
	}
	return states;
}

/** Get the output from the most recent dependency of a step. */
function getLatestDependencyOutput(
	step: WorkflowStep,
	stepOutputs: Record<string, string>,
): string {
	if (step.dependsOn.length === 0) return "";
	const lastDepId = step.dependsOn[step.dependsOn.length - 1];
	return stepOutputs[lastDepId] ?? "";
}

/** Resolve agent name from DB for display in events. */
async function resolveAgentName(
	agentId: string,
	tenantId: string,
): Promise<string> {
	const [agent] = await db
		.select({ name: agentDefinitions.name })
		.from(agentDefinitions)
		.where(
			and(
				eq(agentDefinitions.id, agentId),
				eq(agentDefinitions.tenantId, tenantId),
			),
		);
	return agent?.name ?? "unknown";
}

/** Compose the input string for an agent step, including prior step outputs. */
function composeAgentStepInput(
	step: AgentWorkflowStep,
	workflowInput: Record<string, unknown>,
	stepOutputs: Record<string, string>,
): string {
	const parts: string[] = [];

	const inputSummary = Object.entries(workflowInput)
		.map(([k, v]) => `${k}: ${String(v)}`)
		.join(", ");
	parts.push(`User input: ${inputSummary}`);

	if (step.dependsOn.length > 0) {
		parts.push("\n## Prior Step Outputs");
		for (const depId of step.dependsOn) {
			if (stepOutputs[depId]) {
				parts.push(`### Step "${depId}" (completed)\n${stepOutputs[depId]}`);
			}
		}
	}

	parts.push(`\n## Your Task\n${step.config.taskDescription}`);

	return parts.join("\n");
}

/** Topological sort respecting dependsOn. Throws on cycles. */
function topologicalSort(steps: WorkflowStep[]): WorkflowStep[] {
	const stepMap = new Map(steps.map((s) => [s.id, s]));
	const visited = new Set<string>();
	const visiting = new Set<string>();
	const result: WorkflowStep[] = [];

	function visit(id: string) {
		if (visited.has(id)) return;
		if (visiting.has(id))
			throw new Error(`Cycle detected in workflow steps at "${id}"`);

		visiting.add(id);
		const step = stepMap.get(id);
		if (!step)
			throw new Error(`Step "${id}" referenced in dependsOn but not found`);

		for (const depId of step.dependsOn) {
			visit(depId);
		}

		visiting.delete(id);
		visited.add(id);
		result.push(step);
	}

	for (const step of steps) {
		visit(step.id);
	}

	return result;
}
