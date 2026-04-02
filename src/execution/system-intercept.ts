/**
 * System-agent intercept layer.
 *
 * Checks whether an incoming query should be handled by the system-agent
 * rather than the explicitly selected agent. Runs before agent execution
 * so platform-level questions (listing agents, switching agents/models/themes,
 * inspecting config) always reach the system-agent regardless of selection.
 *
 * Uses keyword matching — no extra LLM call, so no added latency on the
 * happy path (domain queries that don't match fall straight through).
 */

import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { agentDefinitions } from "../db/schema";

const SYSTEM_AGENT_NAME = "system-agent";

/** Patterns that indicate a platform-management intent. */
const META_PATTERNS: RegExp[] = [
	// Querying current state
	/which agent/i,
	/what agent/i,
	/current agent/i,
	/which model/i,
	/what model/i,
	/current model/i,
	/which theme/i,
	/what theme/i,
	/current theme/i,
	/what('s| is) (my |the |our )?(current )?(config|configuration|settings?)/i,

	// Switching / selecting
	/switch (to |the )?agent/i,
	/change (to |the )?agent/i,
	/use the \w+ agent/i,
	/set (the )?agent/i,
	/switch (to |the )?model/i,
	/change (the )?model/i,
	/set (the )?model/i,
	/switch (to |the )?theme/i,
	/change (the )?theme/i,
	/set (the )?theme/i,

	// Listing platform resources
	/list (all )?(agents?|models?|themes?|skills?|workflows?|tools?)/i,
	/what (agents?|models?|themes?|skills?|workflows?|tools?) (are |do we have|are available)/i,
	/available (agents?|models?|themes?|skills?|workflows?|tools?)/i,
	/show (me )?(all )?(the )?(agents?|models?|themes?|skills?|workflows?|tools?)/i,
];

/** Returns true if the input is a platform-management query. */
function isMetaQuery(input: string): boolean {
	return META_PATTERNS.some((pattern) => pattern.test(input));
}

/**
 * Returns the system-agent's ID if:
 *   1. The input is a meta/platform query, AND
 *   2. The system-agent exists and is active for this tenant, AND
 *   3. The requested agent is not already the system-agent.
 *
 * Returns null if the request should proceed to the originally selected agent.
 */
export async function resolveSystemIntercept(
	requestedAgentId: string,
	input: string,
	tenantId: string,
): Promise<string | null> {
	if (!isMetaQuery(input)) return null;

	const [systemAgent] = await db
		.select({ id: agentDefinitions.id })
		.from(agentDefinitions)
		.where(
			and(
				eq(agentDefinitions.tenantId, tenantId),
				eq(agentDefinitions.name, SYSTEM_AGENT_NAME),
				eq(agentDefinitions.status, "active"),
			),
		);

	if (!systemAgent || systemAgent.id === requestedAgentId) return null;

	return systemAgent.id;
}
