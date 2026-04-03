/**
 * Stale execution reaper.
 *
 * Finds agent and workflow executions stuck in "running" status
 * past their expected lifetime, and marks them as "crashed".
 *
 * Run at startup or on a periodic interval to prevent zombie
 * executions from accumulating in the database.
 */

import { and, eq, lt } from "drizzle-orm";
import { db } from "../db/client";
import {
	agentDefinitions,
	agentExecutions,
	workflowExecutions,
} from "../db/schema";

/** Default staleness threshold when agent timeout is unknown (5 minutes). */
const DEFAULT_STALE_THRESHOLD_MS = 5 * 60 * 1000;

/** Extra grace period beyond the configured timeout before marking as crashed. */
const GRACE_PERIOD_MS = 30 * 1000;

export interface ReaperResult {
	agentExecutionsCleaned: number;
	workflowExecutionsCleaned: number;
}

/**
 * Mark stale agent executions as crashed.
 *
 * An execution is stale if:
 *   status = 'running' AND startedAt < now() - (agent.timeoutMs + grace period)
 */
async function reapAgentExecutions(): Promise<number> {
	const cutoff = new Date(
		Date.now() - DEFAULT_STALE_THRESHOLD_MS - GRACE_PERIOD_MS,
	);

	const stale = await db
		.select({
			executionId: agentExecutions.id,
			timeoutMs: agentDefinitions.timeoutMs,
			startedAt: agentExecutions.startedAt,
		})
		.from(agentExecutions)
		.innerJoin(
			agentDefinitions,
			eq(agentExecutions.agentDefinitionId, agentDefinitions.id),
		)
		.where(
			and(
				eq(agentExecutions.status, "running"),
				lt(agentExecutions.startedAt, cutoff),
			),
		);

	let cleaned = 0;
	for (const row of stale) {
		const agentTimeout = row.timeoutMs ?? DEFAULT_STALE_THRESHOLD_MS;
		const elapsed = Date.now() - (row.startedAt?.getTime() ?? 0);

		if (elapsed > agentTimeout + GRACE_PERIOD_MS) {
			await db
				.update(agentExecutions)
				.set({
					status: "crashed",
					error: `Execution appears to have crashed (no activity for ${Math.round(elapsed / 1000)}s, timeout was ${Math.round(agentTimeout / 1000)}s)`,
					completedAt: new Date(),
				})
				.where(eq(agentExecutions.id, row.executionId));
			cleaned++;
		}
	}

	return cleaned;
}

/**
 * Mark stale workflow executions as crashed.
 * Uses the default threshold since workflows don't have a per-definition timeout.
 */
async function reapWorkflowExecutions(): Promise<number> {
	const cutoff = new Date(
		Date.now() - DEFAULT_STALE_THRESHOLD_MS - GRACE_PERIOD_MS,
	);

	const result = await db
		.update(workflowExecutions)
		.set({
			status: "crashed",
			error: "Execution appears to have crashed (exceeded stale threshold)",
			completedAt: new Date(),
		})
		.where(
			and(
				eq(workflowExecutions.status, "running"),
				lt(workflowExecutions.startedAt, cutoff),
			),
		)
		.returning({ id: workflowExecutions.id });

	return result.length;
}

/** Run the reaper. Safe to call at server startup and periodically. */
export async function reapStaleExecutions(): Promise<ReaperResult> {
	const [agentsCleaned, workflowsCleaned] = await Promise.all([
		reapAgentExecutions(),
		reapWorkflowExecutions(),
	]);

	return {
		agentExecutionsCleaned: agentsCleaned,
		workflowExecutionsCleaned: workflowsCleaned,
	};
}
